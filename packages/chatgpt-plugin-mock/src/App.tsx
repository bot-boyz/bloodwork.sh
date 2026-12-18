// The mock: a ChatGPT-shaped page that runs a plugin's tool, renders its widget through the sandbox frame, and plays
// the host (host.ts). Geometry, host context and styles follow what was recorded from ChatGPT web (see README.md).
import { type DialConfig, DialRoot, useDialKitController } from "dialkit"
import "dialkit/styles.css"
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Messages } from "./Messages.tsx"
import styles from "./chatgpt-styles.json"
import { createHost, type DisplayMode, type Host, type HostContext, type LogEntry, type Theme } from "./host.ts"
import {
  callTool,
  capabilities,
  type ElicitParams,
  listTools,
  readResource,
  type Tool,
  toolCallMeta,
  type ToolResult,
  widgetUri
} from "./mcp.ts"

/** The pane the widget sits in. `expanded` is ChatGPT's "Enter full screen": still `fullscreen` to the widget. */
export type Layout = "inline" | "split" | "expanded"

/** `ios`: ChatGPT's iOS app (recorded 2026-10-14), whose header and composer float over a full-screen app. */
export type Device = "desktop" | "mobile" | "ios"

export type Run = {
  readonly tool: Tool
  readonly input: Readonly<Record<string, unknown>>
  readonly result: ToolResult
  readonly uri: string
  readonly html: string
  readonly prefersBorder: boolean
  /** Bumped to remount the widget. */
  readonly mount: number
}

export type ThreadItem = { readonly role: "user" | "assistant" | "event"; readonly text: string }

export type Logged = LogEntry & { readonly id: number }

declare global {
  interface Window {
    mock?: unknown
  }
}

// Keys for thread items and log entries.
let sequence = 0

const RAIL = 52

const HEADER = 53

const THREAD = 482

const INLINE_MAX_WIDTH = 768

const MOBILE = { width: 390, height: 844 }

const IOS = { width: 420, height: 912 }

const SCREENS: Partial<Record<string, typeof MOBILE>> = { mobile: MOBILE, ios: IOS }

/** The iOS app's safe area in full screen: its header (close, title, menu) and its composer (118 with the keyboard down). */
const IOS_INSETS = { top: 122, right: 0, bottom: 118, left: 0 }

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }

// The controls (DialKit panels, persisted in localStorage). Host: what the mock host is like; layout also follows the
// widget's display mode requests and the pane's buttons.
const hostControls = {
  theme: { type: "select", options: ["light", "dark"], default: "light" },
  layout: { type: "select", options: ["inline", "split", "expanded"], default: "inline" },
  device: { type: "select", options: ["desktop", "mobile", "ios"], default: "desktop" },
  // The country in `openai/userLocation`, which ChatGPT sends in a tool call's `_meta` (a hint; "none" sends no
  // location).
  userLocation: { type: "select", options: ["none", "US", "CA", "GB"], default: "none" },
  // The path of a deep link into the app (`/designs/d_…`), sent as `openai/deepLink` to a tool with a global entrypoint
  // (the sidebar app a deep link opens); empty sends none.
  deepLink: { type: "text", default: "", placeholder: "Deep link path, e.g. /orders" },
  // The deep link's URL shape: the plugin link (`…/plugins/<id>/app/<tool>?path=<path>`) or the page ChatGPT web
  // redirects it to (`…/mcp-app/<id>/<tool>#<path>`).
  deepLinkShape: { type: "select", options: ["plugins", "mcp-app"], default: "plugins" },
  styleVariables: true,
  hotReload: true
} satisfies DialConfig

const useScreen = (device: Device) => {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight })
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener("resize", onResize)

    return () => window.removeEventListener("resize", onResize)
  }, [])

  return SCREENS[device] ?? size
}

/**
 * The mock ChatGPT page, playing ChatGPT web as recorded:
 * - Running a tool (the Tool panel, or `window.mock.run(name, input)` in a scripted e2e) shows its widget in the split
 *   pane (expanded on a phone). A tool without a widget leaves the open one alone; its changes reach it however the
 *   plugin pushes them. Answering a rich form continues the same tool call (MCP 2026-07-28 MRTR); rich forms are
 *   offered on desktop and web only.
 * - "Close viewer" moves the widget inline into the thread rather than tearing it down. The Tool panel's "Tear down"
 *   is not something ChatGPT web was seen doing; it tests a widget's teardown handling.
 * - window.openai's globals take the shape ChatGPT web gives them (recorded 2026-10-11). In the iOS app full screen
 *   takes the whole screen, under its floating header.
 * - One host per mounted widget. Host context changes reach it as host-context-changed; a link opens after "Open
 *   external link?"; a widget's message is a hidden user message (no bubble, but the model answers).
 * - Hot reload: when the plugin's server restarts with a changed widget, its URI (a content hash) changes, and the
 *   widget remounts with the same input and result, as a ChatGPT page reload does.
 * - One frame for the widget's whole life, positioned over its slot (in the thread when inline, else in the pane), so
 *   switching display mode moves it without reloading it.
 */
export const App = () => {
  const hostDials = useDialKitController("Host", hostControls, { id: "host", persist: true })

  const settings = {
    theme: hostDials.values.theme as Theme,
    layout: hostDials.values.layout as Layout,
    device: hostDials.values.device as Device,
    hostStyles: hostDials.values.styleVariables,
    autoReload: hostDials.values.hotReload
  }

  const setLayout = (layout: Layout) => hostDials.setValue("layout", layout)
  const [tools, setTools] = useState<ReadonlyArray<Tool>>([])
  const [toolsError, setToolsError] = useState<string>()
  const [run, setRun] = useState<Run>()
  const [thread, setThread] = useState<ReadonlyArray<ThreadItem & { readonly id: number }>>([])
  const [log, setLog] = useState<ReadonlyArray<Logged>>([])
  const [contentHeight, setContentHeight] = useState(240)
  const [widgetState, setWidgetState] = useState<unknown>(null)
  const [form, setForm] = useState<PendingForm>()
  const screen = useScreen(settings.device)
  const sandbox = useRef<HTMLIFrameElement>(null)
  const host = useRef<Host>(undefined)

  const say = (item: ThreadItem) => {
    const id = sequence++
    setThread((items) => [...items, { ...item, id }])
  }

  const addLog = useCallback((entry: LogEntry) => {
    const id = sequence++
    setLog((entries) => [...entries.slice(-299), { ...entry, id }])
  }, [])

  const mobile = settings.device !== "desktop"
  const ios = settings.device === "ios"
  capabilities.current = mobile ? {} : { elicitation: { form: {} } }
  const country = hostDials.values.userLocation
  const deepLink = hostDials.values.deepLink.trim()
  const deepLinkShape = hostDials.values.deepLinkShape as DeepLinkShape
  toolCallMeta.current = country === "none" ? {} : { "openai/userLocation": { country } }
  const layout: Layout = run ? settings.layout : "inline"

  const pane = useMemo(() => {
    const rail = mobile ? 0 : RAIL

    if (layout === "inline")
      return { width: Math.min(INLINE_MAX_WIDTH, screen.width - rail - 32), maxHeight: undefined }
    const left = layout === "split" && !mobile ? rail + THREAD : rail

    return { left, width: screen.width - left, maxHeight: ios ? screen.height : screen.height - HEADER }
  }, [layout, mobile, ios, screen])

  const context = useCallback(
    (): HostContext => ({
      theme: settings.theme,
      displayMode: layout === "inline" ? "inline" : "fullscreen",
      availableDisplayModes: ["inline", "fullscreen"],
      containerDimensions:
        layout === "inline"
          ? { maxWidth: pane.width }
          : { maxHeight: pane.maxHeight ?? screen.height, maxWidth: pane.width },
      safeAreaInsets: ios && layout !== "inline" ? IOS_INSETS : NO_INSETS,
      locale: navigator.language,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      platform: ios ? "mobile" : "web",
      userAgent: "chatgpt",
      deviceCapabilities: { hover: !mobile, touch: mobile },
      toolInfo: { tool: { name: run?.tool.name ?? "", inputSchema: run?.tool.inputSchema } },
      ...(settings.hostStyles && { styles: { variables: styles[settings.theme] } }),
      "openai/viewer-header": false,
      "openai/interactionCursor": "pointer",
      "openai/modelContext": null,
      ...(deepLink &&
        run &&
        isGlobal(run.tool) && {
          "openai/deepLink": { url: deepLinkUrl(run.tool, deepLink, deepLinkShape) }
        })
    }),
    [settings.theme, settings.hostStyles, layout, pane, screen.height, mobile, ios, run, deepLink, deepLinkShape]
  )

  const globals = useMemo(() => {
    const host = context()
    const props = run?.result.structuredContent ?? null

    return {
      displayMode: host.displayMode,
      maxHeight: host.containerDimensions.maxHeight,
      maxWidth: host.containerDimensions.maxWidth,
      theme: host.theme,
      locale: host.locale,
      userAgent: {
        capabilities: host.deviceCapabilities,
        device: ios
          ? { os: "ios", platform: "native", type: "mobile" }
          : { os: "macos", platform: "web", type: mobile ? "mobile" : "desktop" }
      },
      hostInfo: { name: "chatgpt", version: "unknown", client_type: "chatgpt-plugin-mock" },
      isSidebarOpen: false,
      widget: { state: widgetState, props },
      toolInput: run?.input ?? {},
      toolOutput: props,
      toolResponseMetadata: run?.result._meta ?? null,
      widgetState,
      view: { params: props, mode: host.displayMode, isTombstone: false },
      safeArea: { insets: host.safeAreaInsets },
      surfaceBackgroundColor: host.styles?.variables["--color-background-primary"] ?? null
    }
  }, [context, mobile, ios, run, widgetState])

  const refreshTools = useCallback(async () => {
    try {
      const next = await listTools()
      setTools(next)
      setToolsError(undefined)

      return next
    } catch (error) {
      setToolsError(error instanceof Error ? error.message : String(error))

      return undefined
    }
  }, [])

  const mount = useCallback(async (tool: Tool, input: Readonly<Record<string, unknown>>, result: ToolResult) => {
    const uri = widgetUri(tool)
    const resource = uri === undefined ? undefined : await readResource(uri)

    if (!uri || !resource?.text) return setRun(undefined)
    const openaiUi = resource._meta?.["openai/ui"] as { preferredDisplayMode?: DisplayMode } | undefined
    const ui = resource._meta?.ui as { prefersBorder?: boolean } | undefined
    setWidgetState(null)
    setRun((previous) => ({
      tool,
      input,
      result,
      uri,
      html: resource.text!,
      prefersBorder: ui?.prefersBorder ?? false,
      mount: (previous?.mount ?? 0) + 1
    }))

    return openaiUi
  }, [])

  const runTool = async (tool: Tool, input: Readonly<Record<string, unknown>>) => {
    say({ role: "user", text: `Run ${tool.title ?? tool.name} ${JSON.stringify(input)}` })
    await finish(tool, input, await callTool(tool.name, input))
  }

  const finish = async (tool: Tool, input: Readonly<Record<string, unknown>>, result: ToolResult) => {
    if (result.resultType === "input_required") {
      const [key, request] =
        Object.entries(result.inputRequests ?? {}).find(([, r]) => r.method === "elicitation/create") ?? []

      if (!key || !request) return say({ role: "event", text: "Mock: input_required without a form elicitation" })

      return setForm({ tool, input, key, params: request.params, requestState: result.requestState })
    }

    const text = (result.content as ReadonlyArray<{ text?: string }> | undefined)?.[0]?.text ?? ""

    if (!widgetUri(tool)) return say({ role: "assistant", text: `${tool.title ?? tool.name}: ${text.slice(0, 160)}` })
    say({ role: "assistant", text: `Opened ${tool.title ?? tool.name}.` })
    await mount(tool, input, result)

    if (!mobile) setLayout("split")
  }

  const answer = async (pending: PendingForm, content: Readonly<Record<string, unknown>> | undefined) => {
    setForm(undefined)
    const response = content ? { action: "accept", content } : { action: "cancel" }

    const result = await callTool(pending.tool.name, pending.input, {
      inputResponses: { [pending.key]: response },
      ...(pending.requestState === undefined ? {} : { requestState: pending.requestState })
    })

    await finish(pending.tool, pending.input, result)
  }

  const closeViewer = () => setLayout("inline")

  const teardown = async () => {
    await host.current?.teardown("closed")
    setRun(undefined)
  }

  const answerWindowOpenai = async (name: string, args: ReadonlyArray<unknown>): Promise<unknown> => {
    const first = args[0] as Readonly<Record<string, string>> | undefined

    switch (name) {
      case "callTool":
        return callTool(String(args[0]), (args[1] ?? {}) as Record<string, unknown>)
      case "sendFollowUpMessage":
        return say({ role: "event", text: `Follow-up message → model turn: ${first?.prompt}` })
      case "openExternal":
        if (window.confirm(`Open external link?\n\n${first?.href}`)) window.open(first?.href, "_blank", "noopener")

        return
      case "requestDisplayMode":
        return { mode: requestDisplayMode(first?.mode as DisplayMode) }
      case "setWidgetState":
        return setWidgetState(args[0])
      case "notifyIntrinsicWidth":
        return
      case "requestClose":
        return closeViewer()
      case "selectFiles":
        return pickFiles()
      case "getFileDownloadUrl":
        return { downloadUrl: `${location.origin}/files/${first?.fileId}` }
      case "uploadFile":
        return uploadFile(args[0] as File).then(({ fileId }) => ({ fileId }))
      default:
        throw new Error(`window.openai.${name} isn't implemented by the mock`)
    }
  }

  const requestDisplayMode = (mode: DisplayMode): DisplayMode => {
    const next: Layout = mode === "inline" ? "inline" : mobile ? "expanded" : "split"
    setLayout(next)

    return next === "inline" ? "inline" : "fullscreen"
  }

  const toolDials = useDialKitController(
    "Tool",
    {
      tool: {
        type: "select",
        options: tools.length > 0 ? tools.map((tool) => ({ value: tool.name, label: tool.name })) : ["…"],
        default: tools.find((tool) => widgetUri(tool))?.name ?? "…"
      },
      arguments: { type: "text", default: "{}", placeholder: "JSON arguments" },
      run: { type: "action", label: "Run" },
      resend: { type: "action", label: "Resend result" },
      teardown: { type: "action", label: "Tear down" }
    },
    {
      id: "tool",
      persist: true,
      // oxlint-disable-next-line typescript/no-misused-promises -- dialkit ignores the result; the handler catches its own failures
      onAction: async (action) => {
        try {
          if (action === "resend") return run && host.current?.sendToolResult(run.result)

          if (action === "teardown") return await teardown()
          const tool = tools.find((candidate) => candidate.name === toolDials.values.tool)

          if (!tool) throw new Error(`No tool named ${toolDials.values.tool}`)
          await runTool(tool, JSON.parse(toolDials.values.arguments || "{}"))
        } catch (error) {
          say({ role: "event", text: `Mock: ${error instanceof Error ? error.message : String(error)}` })
        }
      }
    }
  )

  const scripted = useEffectEvent(() => ({ runTool, tools, hostDials }))
  useEffect(() => {
    window.mock = {
      run: async (name: string, input: Readonly<Record<string, unknown>> = {}) => {
        const tool = scripted().tools.find((candidate) => candidate.name === name)

        if (!tool) throw new Error(`No tool named ${name}`)
        await scripted().runTool(tool, input)
      },
      set: (key: keyof typeof hostControls, value: string | boolean) => scripted().hostDials.setValue(key, value),
      ready: () => scripted().tools.length > 0
    }
  }, [])

  const live = useEffectEvent(() => ({ context, run, globals, answerWindowOpenai, requestDisplayMode, say, addLog }))

  const mounted = run?.mount
  useEffect(() => {
    if (mounted === undefined) return
    const { say, addLog } = live()

    const instance = createHost(() => sandbox.current?.contentWindow, {
      context: () => live().context(),
      toolInput: () => live().run?.input ?? {},
      toolResult: () => live().run?.result,
      callTool,
      requestDisplayMode: (mode) => live().requestDisplayMode(mode),
      openLink: (url) => {
        if (window.confirm(`Open external link?\n\n${url}`)) window.open(url, "_blank", "noopener")
      },
      message: (params) => say({ role: "event", text: `Hidden user message → model turn: ${messageText(params)}` }),
      updateModelContext: (params) => say({ role: "event", text: `Model context: ${messageText(params)}` }),
      sizeChanged: (size) => size.height !== undefined && setContentHeight(size.height),
      log: addLog
    })

    host.current = instance

    const onMessage = (event: MessageEvent) => {
      if (event.source !== sandbox.current?.contentWindow) return
      const target = sandbox.current?.contentWindow

      if (event.data?.type === "mock/ready")
        target?.postMessage({ type: "mock/load", html: live().run?.html, globals: live().globals }, "*")

      if (event.data?.type === "mock/size") setContentHeight(event.data.height)

      if (event.data?.type === "mock/openai") {
        const { id, name, args } = event.data
        addLog({ at: Date.now(), direction: "widget→host", message: { openai: name, args } })
        live()
          .answerWindowOpenai(name, args)
          .then(
            (result) => target?.postMessage({ type: "mock/openai-result", id, result }, "*"),
            (error) =>
              target?.postMessage({ type: "mock/openai-result", id, error: String(error?.message ?? error) }, "*")
          )
      }
    }

    window.addEventListener("message", onMessage)

    return () => {
      instance.dispose()
      window.removeEventListener("message", onMessage)
    }
  }, [mounted])

  const previous = useRef<HostContext>(undefined)
  useEffect(() => {
    const next = context()
    const before = previous.current
    previous.current = next

    if (!before) return

    const changed = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => JSON.stringify(before[key as keyof HostContext]) !== JSON.stringify(value)
      )
    )

    if (Object.keys(changed).length > 0) host.current?.contextChanged(changed)
  }, [context])

  const previousGlobals = useRef(globals)
  useEffect(() => {
    const before = previousGlobals.current as Record<string, unknown>
    previousGlobals.current = globals

    const changed = Object.fromEntries(
      Object.entries(globals).filter(([key, value]) => JSON.stringify(before[key]) !== JSON.stringify(value))
    )

    if (Object.keys(changed).length > 0)
      sandbox.current?.contentWindow?.postMessage({ type: "mock/globals", globals: changed }, "*")
  }, [globals])

  useEffect(() => {
    void refreshTools()

    if (!settings.autoReload) return

    const timer = setInterval(async () => {
      const current = live().run
      const next = await refreshTools()
      const tool = next?.find((candidate) => candidate.name === current?.tool.name)

      if (current && tool && widgetUri(tool) !== current.uri) await mount(tool, current.input, current.result)
    }, 1000)

    return () => clearInterval(timer)
  }, [settings.autoReload, refreshTools, mount])

  const frameHeight = layout === "inline" ? contentHeight : (pane.maxHeight ?? screen.height)
  const slot = useRef<HTMLDivElement>(null)
  const screenRef = useRef<HTMLDivElement>(null)
  const [slotRect, setSlotRect] = useState({ left: 0, top: 0 })
  useLayoutEffect(() => {
    const measure = () => {
      const target = slot.current?.getBoundingClientRect()
      const origin = screenRef.current?.getBoundingClientRect()

      if (!target || !origin) return
      const next = { left: target.left - origin.left, top: target.top - origin.top }
      setSlotRect((current) => (current.left === next.left && current.top === next.top ? current : next))
    }

    measure()
    const messages = slot.current?.parentElement
    messages?.addEventListener("scroll", measure, { passive: true })
    window.addEventListener("resize", measure)

    return () => {
      messages?.removeEventListener("scroll", measure)
      window.removeEventListener("resize", measure)
    }
  })
  const position = layout === "inline" ? slotRect : { left: pane.left ?? 0, top: ios ? 0 : HEADER }

  const frame = run && (
    <div
      className={`widget ${layout} ${run.prefersBorder && layout === "inline" ? "bordered" : ""}`}
      style={{ ...position, width: pane.width, height: frameHeight }}
    >
      <iframe
        key={run.mount}
        ref={sandbox}
        title={run.tool.title ?? run.tool.name}
        src={`${location.protocol}//127.0.0.1:${location.port}/sandbox`}
        // oxlint-disable-next-line react-doctor/iframe-missing-sandbox -- 127.0.0.1 is another origin than the mock's page, as ChatGPT's sandbox is
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      />
    </div>
  )

  return (
    <div className="mock" data-theme={settings.theme} data-device={settings.device}>
      <div className="screen" ref={screenRef} style={{ width: screen.width, height: screen.height }}>
        {!mobile && <nav className="rail" />}
        <section className={`thread ${layout}`}>
          <header className="thread-header">ChatGPT</header>
          <div className="messages">
            {thread.map((item) => (
              <div key={item.id} className={`message ${item.role}`}>
                {item.text}
              </div>
            ))}
            {form && <RichForm form={form} onAnswer={(content) => void answer(form, content)} />}
            {run && layout === "inline" && (
              <div ref={slot} className="slot" style={{ width: pane.width, height: frameHeight }} />
            )}
          </div>
          {layout !== "expanded" && <Composer />}
        </section>
        {layout !== "inline" && ios && (
          <>
            <header className="ios-header">
              <button type="button" aria-label="Close" onClick={closeViewer}>
                ✕
              </button>
              <span>{run?.tool.title ?? run?.tool.name}</span>
              <button type="button" aria-label="More">
                •••
              </button>
            </header>
            <Composer floating />
          </>
        )}
        {layout !== "inline" && !ios && (
          <section className={`pane ${layout}`} style={{ left: pane.left, width: pane.width }}>
            <header className="pane-header">
              <span className="chip">{run?.tool.title ?? run?.tool.name}</span>
              <span className="spacer" />
              {!mobile && (
                <button type="button" onClick={() => setLayout(layout === "split" ? "expanded" : "split")}>
                  {layout === "split" ? "Enter full screen" : "Exit full screen"}
                </button>
              )}
              <button type="button" onClick={closeViewer}>
                Close
              </button>
            </header>
            {layout === "expanded" && !mobile && <Composer floating />}
          </section>
        )}
        {frame}
      </div>
      <DialRoot position="top-right" theme="dark" productionEnabled />
      <Messages log={log} clearLog={() => setLog([])} mcpError={toolsError} />
    </div>
  )
}

type PendingForm = {
  readonly tool: Tool
  readonly input: Readonly<Record<string, unknown>>
  readonly key: string
  readonly params: ElicitParams
  readonly requestState: string | undefined
}

/** ChatGPT's native rich form: a single choice whose options carry thumbnails renders as an image grid. */
const RichForm = ({
  form,
  onAnswer
}: {
  form: PendingForm
  onAnswer: (content: Readonly<Record<string, unknown>> | undefined) => void
}) => {
  const fields = Object.entries(form.params.requestedSchema?.properties ?? {})
  const [values, setValues] = useState<Record<string, string>>({})

  return (
    <form
      className="message rich-form"
      onSubmit={(event) => {
        event.preventDefault()
        onAnswer(values)
      }}
    >
      <p>{form.params.message}</p>
      {fields.map(([name, field]) =>
        field.oneOf ? (
          <div key={name} className={field.oneOf.some((o) => o["x-openai-thumbnail"]) ? "choices grid" : "choices"}>
            {field.oneOf.map((option) => (
              <button
                key={option.const}
                type="button"
                aria-pressed={values[name] === option.const}
                onClick={() => setValues((v) => ({ ...v, [name]: option.const }))}
              >
                {option["x-openai-thumbnail"] && <img src={option["x-openai-thumbnail"]} alt="" />}
                <strong>{option.title}</strong>
                {option.description && <span>{option.description}</span>}
              </button>
            ))}
          </div>
        ) : (
          <input
            key={name}
            placeholder={field.title ?? name}
            onChange={(event) => setValues((v) => ({ ...v, [name]: event.target.value }))}
          />
        )
      )}
      <div className="actions">
        <button type="button" onClick={() => onAnswer(undefined)}>
          Cancel
        </button>
        <button type="submit" disabled={(form.params.requestedSchema?.required ?? []).some((name) => !values[name])}>
          Submit
        </button>
      </div>
    </form>
  )
}

const Composer = ({ floating = false }: { floating?: boolean }) => (
  <div className={`composer ${floating ? "floating" : ""}`}>Ask anything</div>
)

const messageText = (params: unknown) => {
  const content = (params as { content?: ReadonlyArray<{ text?: string }> })?.content

  return content?.map((block) => block.text ?? "").join(" ") || JSON.stringify(params)
}

/** A tool with a global entrypoint is the app that a deep link (or ChatGPT's sidebar) opens. */
const isGlobal = (tool: Tool) =>
  (tool._meta?.["openai/ui"] as { entrypoints?: ReadonlyArray<{ type?: string }> } | undefined)?.entrypoints?.some(
    (entrypoint) => entrypoint.type === "global"
  ) ?? false

type DeepLinkShape = "plugins" | "mcp-app"

/**
 * A deep link in one of ChatGPT's shapes: the documented `chatgpt.com/plugins/<id>/app/<tool>?path=<path>`, or the
 * page ChatGPT web redirects that to, `chatgpt.com/mcp-app/<connector id>/<tool>#<path>`.
 */
const deepLinkUrl = (tool: Tool, path: string, shape: DeepLinkShape) =>
  shape === "mcp-app"
    ? `https://chatgpt.com/mcp-app/chatgpt-plugin-mock/${tool.name}#${path}`
    : `https://chatgpt.com/plugins/chatgpt-plugin-mock/app/${tool.name}?path=${encodeURIComponent(path)}`

type StoredFile = { readonly fileId: string; readonly fileName: string; readonly mimeType: string }

/** Stores a file in the mock server's /files, as ChatGPT's library would. */
const uploadFile = async (file: File): Promise<StoredFile> => {
  const body = new FormData()
  body.set("file", file)

  const response = await fetch("/files", { method: "POST", body })

  if (!response.ok) throw new Error(`The mock's file store answered ${response.status}.`)

  return response.json()
}

// ChatGPT's file library, played by a file input and the mock server's /files store.
const pickFiles = () =>
  new Promise<ReadonlyArray<StoredFile>>((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.multiple = true
    input.onchange = async () => resolve(await Promise.all(Array.from(input.files ?? []).map(uploadFile)))
    input.oncancel = () => resolve([])
    input.click()
  })
