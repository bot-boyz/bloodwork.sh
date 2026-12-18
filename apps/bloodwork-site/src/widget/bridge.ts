// The MCP Apps bridge to the host (Claude, ChatGPT): JSON-RPC 2.0 over postMessage with window.parent, as Prompt
// Printing's widget does. Keeps the host context, the tool input and the tool result in a store React reads through
// the hooks below, and tells the host the content's height.
import { useSyncExternalStore } from "react"

export type HostContext = {
  readonly theme?: "light" | "dark"
  readonly displayMode?: "inline" | "fullscreen" | "pip"
  /** The tool whose result this widget shows. */
  readonly toolInfo?: { readonly tool?: { readonly name?: string } }
}

/** A tool result. `structuredContent` is whatever the server sent; `S` is the caller's claim about it, not checked. */
export type ToolResult<S = unknown> = {
  readonly content?: ReadonlyArray<{ readonly type: string; readonly text?: string }>
  readonly structuredContent?: S
  readonly isError?: boolean
}

type State = {
  readonly host: HostContext
  readonly toolInput: Readonly<Record<string, unknown>> | undefined
  readonly toolResult: ToolResult | undefined
}

let state: State = { host: {}, toolInput: undefined, toolResult: undefined }

const listeners = new Set<() => void>()

const update = (next: Partial<State>) => {
  state = { ...state, ...next }

  for (const listener of listeners) listener()
}

const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>()

let nextId = 1

const post = (message: object) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*")

const request = <A>(method: string, params: unknown) => {
  const id = nextId++
  post({ id, method, params })

  // SAFETY: `A` is the caller's claim about this method's result (as with ToolResult's `S`); the host answers it.
  return new Promise<A>((resolve, reject) => pending.set(id, { resolve: resolve as (value: unknown) => void, reject }))
}

// The host's answers and notifications. It asks before unmounting us (ui/resource-teardown); there's nothing to save,
// so the answer is empty.
window.addEventListener(
  "message",
  (event) => {
    if (event.source !== window.parent) return
    const message = event.data

    if (message?.jsonrpc !== "2.0") return
    const waiting = message.id === undefined ? undefined : pending.get(message.id)

    if (waiting) {
      pending.delete(message.id)
      message.error ? waiting.reject(message.error) : waiting.resolve(message.result)

      return
    }

    if (message.method === "ui/resource-teardown") post({ id: message.id, result: {} })

    if (message.method === "ui/notifications/tool-input") update({ toolInput: message.params?.arguments })

    if (message.method === "ui/notifications/tool-result") update({ toolResult: message.params })

    if (message.method === "ui/notifications/host-context-changed")
      update({ host: { ...state.host, ...message.params } })
  },
  { passive: true }
)

/** The MCP Apps handshake: the host sends tool input and results only after ui/notifications/initialized. */
export const connect = async () => {
  const result = await request<{ hostContext?: HostContext }>("ui/initialize", {
    appInfo: { name: "bloodwork.sh", version: "1" },
    appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    protocolVersion: "2026-01-26"
  })

  update({ host: { ...state.host, ...result.hostContext } })
  post({ method: "ui/notifications/initialized", params: {} })
}

/** Calls a tool on our MCP server through the host. */
export const callTool = <S = unknown>(name: string, args: Readonly<Record<string, unknown>>) =>
  request<ToolResult<S>>("tools/call", { name, arguments: args })

/** Tells the host how tall the content is; inline, hosts size the frame to it. */
export const notifySize = (height: number) =>
  post({ method: "ui/notifications/size-changed", params: { height: Math.ceil(height) } })

/** Opens a URL outside the host (the host may ask the user first). */
export const openLink = (url: string) => request<unknown>("ui/open-link", { url })

/** Sends the model a message as the user; the model answers it as a turn. */
export const sendMessage = (text: string) =>
  request<unknown>("ui/message", { role: "user", content: [{ type: "text", text }] })

const subscribe = (listener: () => void) => {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

const useBridge = <A>(select: (state: State) => A) => useSyncExternalStore(subscribe, () => select(state))

export const useHostContext = () => useBridge((state) => state.host)

export const useToolInput = <A extends Readonly<Record<string, unknown>>>() =>
  // SAFETY: `A` is the caller's claim about the tool's arguments, which the host passes through as the model sent them.
  useBridge((state) => state.toolInput as A | undefined)

// SAFETY: `S` is the caller's claim about structuredContent, unchecked, as ToolResult says.
export const useToolResult = <S>() => useBridge((state) => state.toolResult as ToolResult<S> | undefined)

/** bloodwork.sh's origin, which the server writes into the page when it serves it (apps/bloodwork's src/mcp.ts). */
export const ORIGIN =
  document.querySelector<HTMLMetaElement>('meta[name="bloodwork-origin"]')?.content ?? "https://bloodwork.sh"
