// The host side of MCP Apps (JSON-RPC 2.0 over postMessage), the way ChatGPT plays it: answers ui/initialize with the
// host context, delivers the tool input and result once the widget says it's initialized, pushes context changes, and
// serves the widget's requests (tools/call, display mode, links, messages). It talks to the sandbox frame, which relays
// to the widget.
import type { ToolResult } from "./mcp.ts"

export type Theme = "light" | "dark"

export type DisplayMode = "inline" | "fullscreen" | "pip"

/** What ChatGPT sends as `hostContext` (fields as recorded from ChatGPT web). */
export type HostContext = {
  readonly theme: Theme
  readonly displayMode: DisplayMode
  readonly availableDisplayModes: ReadonlyArray<DisplayMode>
  readonly containerDimensions: {
    readonly maxHeight?: number
    readonly maxWidth?: number
  }
  readonly safeAreaInsets: {
    readonly top: number
    readonly right: number
    readonly bottom: number
    readonly left: number
  }
  readonly locale: string
  readonly timeZone: string
  readonly platform: "web" | "mobile"
  readonly userAgent: string
  readonly deviceCapabilities: { readonly hover: boolean; readonly touch: boolean }
  readonly toolInfo: { readonly tool: { readonly name: string; readonly inputSchema?: unknown } }
  readonly styles?: { readonly variables: Readonly<Record<string, string>> }
  readonly [key: `openai/${string}`]: unknown
}

export type LogEntry = {
  readonly at: number
  readonly direction: "host→widget" | "widget→host" | "sandbox"
  readonly message: unknown
}

type RpcMessage = {
  readonly jsonrpc: "2.0"
  readonly id?: number | string
  readonly method?: string
  readonly params?: Record<string, unknown>
  readonly result?: unknown
  readonly error?: unknown
}

export type HostHandlers = {
  readonly context: () => HostContext
  readonly toolInput: () => Readonly<Record<string, unknown>>
  readonly toolResult: () => ToolResult | undefined
  readonly callTool: (name: string, args: Readonly<Record<string, unknown>>) => Promise<ToolResult>
  readonly requestDisplayMode: (mode: DisplayMode) => DisplayMode
  readonly openLink: (url: string) => void
  readonly message: (params: unknown) => void
  readonly updateModelContext: (params: unknown) => void
  readonly sizeChanged: (size: { readonly width?: number; readonly height?: number }) => void
  readonly log: (entry: LogEntry) => void
}

export type Host = {
  /** Sends a ui/notifications/host-context-changed with just the changed fields. */
  readonly contextChanged: (changed: Partial<HostContext>) => void
  readonly sendToolResult: (result: ToolResult) => void
  /** Asks the widget to tear down (ui/resource-teardown) and waits for its answer. */
  readonly teardown: (reason: string) => Promise<unknown>
  readonly dispose: () => void
}

export const PROTOCOL_VERSION = "2026-01-26"

export const createHost = (sandbox: () => Window | null | undefined, handlers: HostHandlers): Host => {
  let initialized = false
  let nextId = 1
  const pending = new Map<number | string, (message: RpcMessage) => void>()

  const post = (message: Omit<RpcMessage, "jsonrpc">) => {
    const full = { jsonrpc: "2.0" as const, ...message }
    handlers.log({ at: Date.now(), direction: "host→widget", message: full })
    sandbox()?.postMessage(full, "*")
  }

  const respond = (id: number | string, result: unknown) => post({ id, result })
  const fail = (id: number | string, code: number, message: string) => post({ id, error: { code, message } })
  const notify = (method: string, params: Record<string, unknown>) => post({ method, params })

  const deliver = () => {
    notify("ui/notifications/tool-input", { arguments: handlers.toolInput() })
    const result = handlers.toolResult()

    if (result) notify("ui/notifications/tool-result", { ...result })
  }

  const handle = async (message: RpcMessage) => {
    const params = message.params ?? {}
    const id = message.id

    switch (message.method) {
      case "ui/initialize":
        return respond(id!, {
          protocolVersion: PROTOCOL_VERSION,
          hostInfo: { name: "chatgpt-plugin-mock", version: "0.0.1" },
          hostCapabilities: { openLinks: {}, serverTools: {}, logging: {} },
          hostContext: handlers.context()
        })
      case "ui/notifications/initialized":
        initialized = true

        return deliver()
      case "tools/call":
        try {
          return respond(
            id!,
            await handlers.callTool(String(params.name), (params.arguments ?? {}) as Record<string, unknown>)
          )
        } catch (error) {
          return fail(id!, -32603, error instanceof Error ? error.message : String(error))
        }

      case "ui/request-display-mode":
        return respond(id!, { mode: handlers.requestDisplayMode(params.mode as DisplayMode) })
      case "ui/open-link":
        handlers.openLink(String(params.url))

        return respond(id!, {})
      case "ui/message":
        handlers.message(params)

        return respond(id!, {})
      case "ui/update-model-context":
        handlers.updateModelContext(params)

        return respond(id!, {})
      case "ui/notifications/size-changed":
        return handlers.sizeChanged(params as { width?: number; height?: number })
      case "ping":
        return respond(id!, {})
      default:
        if (id !== undefined && message.method !== undefined) fail(id, -32601, `Method not found: ${message.method}`)
    }
  }

  const listener = (event: MessageEvent) => {
    if (event.source !== sandbox()) return
    const message = event.data as RpcMessage

    if (message?.jsonrpc !== "2.0") return
    handlers.log({ at: Date.now(), direction: "widget→host", message })

    if (message.method === undefined && message.id !== undefined) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)

      return
    }

    void handle(message)
  }

  window.addEventListener("message", listener)

  return {
    contextChanged: (changed) => initialized && notify("ui/notifications/host-context-changed", changed),
    sendToolResult: (result) => initialized && notify("ui/notifications/tool-result", { ...result }),
    teardown: (reason) => {
      const id = nextId++
      const answer = new Promise<unknown>((resolve) => pending.set(id, resolve))
      post({ id, method: "ui/resource-teardown", params: { reason } })

      return Promise.race([answer, new Promise((resolve) => setTimeout(resolve, 1000, "timed out"))])
    },
    dispose: () => window.removeEventListener("message", listener)
  }
}
