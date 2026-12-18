// An older MCP client against one of our stateless 2026-07-28 servers (packages/mcp-legacy): the official TypeScript
// SDK's client, pinned at 1.32.1, which speaks Streamable HTTP 2025-11-25 (`initialize`, then
// `notifications/initialized`, no per-request protocol metadata), plus raw handshakes offering 2025-06-18 and
// 2025-03-26 (codex-cli's). Each check records the exchange (every request and response) as an artifact.
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { type CallToolResult, CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"
import { check } from "./harness.ts"

type Exchange = {
  http: string
  rpc: string | undefined
  request: unknown
  status: number
  headers: Record<string, string>
  body: string
}

export interface LegacyMcpOptions {
  /** The section's label, e.g. "bloodwork". */
  readonly label: string
  /** The MCP endpoint as fetched (e.g. http://localhost:8710/). */
  readonly url: string
  /** The Host header, where the endpoint is told apart by host (mcp.localhost:8710). */
  readonly host?: string
  /** Headers on every request (e.g. a bearer token). */
  readonly headers?: Record<string, string>
  /** A read-only tool call, and what its result must show (an error message, or undefined when it's right). */
  readonly call: {
    readonly name: string
    readonly arguments: Record<string, unknown>
    readonly verify: (result: CallToolResult) => string | undefined
  }
  readonly save: (name: string, data: string) => Promise<unknown>
}

export const legacyMcpChecks = async (options: LegacyMcpOptions) => {
  const exchanges: Array<Exchange> = []

  const recording = async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers)

    if (options.host) headers.set("host", options.host)

    for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value)
    const response = await fetch(input, { ...init, headers })
    const body = await response.clone().text()
    const request: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null
    exchanges.push({
      http: init?.method ?? "GET",
      rpc: typeof request === "object" && request && "method" in request ? String(request.method) : undefined,
      request,
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body
    })

    return response
  }

  await check(
    `${options.label}: an older client (MCP SDK 1.32.1) initializes, lists tools and calls ${options.call.name}`,
    async (c) => {
      exchanges.length = 0
      const client = new Client({ name: "bloodwork-e2e-legacy", version: "1.32.1" })
      const transport = new StreamableHTTPClientTransport(new URL(options.url), { fetch: recording })

      try {
        await client.connect(transport)
        const server = client.getServerVersion()
        c.expect(server?.name, `no serverInfo: ${JSON.stringify(server)}`)
        const { tools } = await client.listTools()
        c.expect(
          tools.some((tool) => tool.name === options.call.name),
          `tools: ${tools.map((t) => t.name).join(", ")}`
        )

        const result = await client.callTool(
          { name: options.call.name, arguments: options.call.arguments },
          CallToolResultSchema
        )

        c.expect(!result.isError, `${options.call.name} failed: ${JSON.stringify(result.content).slice(0, 300)}`)
        const problem = options.call.verify(CallToolResultSchema.parse(result))
        c.expect(problem === undefined, `${options.call.name}: ${problem}`)
        c.note(`${server!.name} ${server!.version} on ${transport.protocolVersion ?? "?"}: ${tools.length} tools`)
      } finally {
        await client.close()
        await options.save("legacy-sdk-exchange.json", JSON.stringify(exchanges, null, 2))
      }

      const methods = exchanges.flatMap((e) => (e.rpc ? [e.rpc] : []))

      for (const method of ["initialize", "notifications/initialized", "tools/list", "tools/call"]) {
        c.expect(methods.includes(method), `no ${method} sent: ${methods.join(", ")}`)
      }

      c.expect(
        exchanges.every((e) => e.headers["mcp-session-id"] === undefined),
        "a response issued Mcp-Session-Id"
      )
      const initialized = exchanges.find((e) => e.rpc === "notifications/initialized")
      c.expect(initialized?.status === 202, `notifications/initialized: HTTP ${initialized?.status}`)
    }
  )

  await check(
    `${options.label}: initialize offering 2025-06-18 or 2025-03-26 gets that version; GET is 405`,
    async (c) => {
      exchanges.length = 0
      const versions: Array<string> = []

      for (const version of ["2025-06-18", "2025-03-26"]) {
        const response = await recording(options.url, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: version,
              capabilities: {},
              clientInfo: { name: "bloodwork-e2e-raw", version: "0" }
            }
          })
        })

        const body = (await response.json()) as { result?: { protocolVersion?: string } }
        c.expect(body.result?.protocolVersion === version, `offered ${version}: ${JSON.stringify(body).slice(0, 300)}`)
        versions.push(version)
      }

      const get = await recording(options.url, { method: "GET", headers: { accept: "text/event-stream" } })
      await options.save("legacy-raw-exchange.json", JSON.stringify(exchanges, null, 2))
      c.expect(get.status === 405, `GET: HTTP ${get.status}`)
      c.note(`echoed ${versions.join(", ")}; GET 405`)
    }
  )
}
