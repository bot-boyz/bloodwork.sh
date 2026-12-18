// A minimal MCP client for the mock host: stateless MCP 2026-07-28 over HTTP, through the mock server's /mcp proxy
// (which forwards to the plugin's server, so the browser needs no CORS from it).

const PROTOCOL_VERSION = "2026-07-28"

export type Tool = {
  readonly name: string
  readonly title?: string
  readonly description?: string
  readonly inputSchema?: unknown
  readonly _meta?: Readonly<Record<string, unknown>>
}

export type ToolResult = {
  /** MCP 2026-07-28: "input_required" when the server needs the user's input first (rich forms). */
  readonly resultType?: "complete" | "input_required"
  readonly inputRequests?: Readonly<Record<string, { readonly method: string; readonly params: ElicitParams }>>
  readonly requestState?: string
  readonly content?: ReadonlyArray<unknown>
  readonly structuredContent?: unknown
  readonly isError?: boolean
  readonly _meta?: Readonly<Record<string, unknown>>
}

/** A form-mode elicitation, as ChatGPT renders it natively. */
export type ElicitParams = {
  readonly mode?: "form" | "url"
  readonly message?: string
  readonly requestedSchema?: {
    readonly properties?: Readonly<
      Record<
        string,
        {
          readonly type?: string
          readonly title?: string
          readonly oneOf?: ReadonlyArray<{
            readonly const: string
            readonly title: string
            readonly description?: string
            readonly "x-openai-thumbnail"?: string
          }>
        }
      >
    >
    readonly required?: ReadonlyArray<string>
  }
}

/** What the client says it supports. Rich forms (form elicitation) are desktop and web only. */
export const capabilities = { current: { elicitation: { form: {} } } as Readonly<Record<string, unknown>> }

/** ChatGPT's own `_meta` on tool calls, such as the `openai/userLocation` hint. */
export const toolCallMeta = { current: {} as Readonly<Record<string, unknown>> }

export type ResourceContents = {
  readonly uri: string
  readonly mimeType?: string
  readonly text?: string
  readonly _meta?: Readonly<Record<string, unknown>>
}

export class McpError extends Error {
  constructor(readonly error: { readonly code: number; readonly message: string; readonly data?: unknown }) {
    super(error.message)
  }
}

let nextId = 1

/**
 * One JSON-RPC request to the plugin's MCP server. ChatGPT documents `openai/userAgent` (a string) on tool calls; the
 * mock is a browser, so it sends its own.
 */
const send = async <A>(method: string, params: Readonly<Record<string, unknown>>, routingName?: string) => {
  // oxlint-disable-next-line react-doctor/no-fetch-response-used-without-status-check -- a JSON-RPC error is JSON at any status, checked below
  const response = await fetch("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSION,
      "mcp-method": method,
      ...(routingName === undefined ? {} : { "mcp-name": routingName })
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: nextId++,
      method,
      params: {
        ...params,
        _meta: {
          ...(method === "tools/call" ? { "openai/userAgent": navigator.userAgent, ...toolCallMeta.current } : {}),
          "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
          "io.modelcontextprotocol/clientCapabilities": capabilities.current,
          "io.modelcontextprotocol/clientInfo": { name: "chatgpt-plugin-mock", version: "0.0.1" }
        }
      }
    })
  })

  const message = await response.json()

  if (message.error) throw new McpError(message.error)

  return message.result as A
}

export const listTools = () => send<{ tools: ReadonlyArray<Tool> }>("tools/list", {}).then((result) => result.tools)

export const callTool = (
  name: string,
  args: Readonly<Record<string, unknown>>,
  continuation?: { readonly inputResponses: Readonly<Record<string, unknown>>; readonly requestState?: string }
) => send<ToolResult>("tools/call", { name, arguments: args, ...continuation }, name)

export const readResource = (uri: string) =>
  send<{ contents: ReadonlyArray<ResourceContents> }>("resources/read", { uri }, uri).then(
    (result) => result.contents[0]
  )

/** The UI resource a tool renders into, if any (MCP Apps `ui.resourceUri`, or ChatGPT's `openai/outputTemplate`). */
export const widgetUri = (tool: Tool) => {
  const ui = tool._meta?.ui as { resourceUri?: string } | undefined

  return ui?.resourceUri ?? (tool._meta?.["openai/outputTemplate"] as string | undefined)
}
