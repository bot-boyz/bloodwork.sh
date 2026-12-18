// Older MCP clients (Streamable HTTP, 2025-11-25 and before: an `initialize` handshake, no per-request protocol
// metadata) on a server that speaks only stateless MCP 2026-07-28 (`McpServer.layerHttp` with `v2026_07_28`).
// Effect's own adapters for those versions keep sessions in the isolate's memory and issue `Mcp-Session-Id`, which a
// Worker can't honour (the next request may reach another isolate). This translates instead, still stateless: no
// session id is issued, and every request is answered on its own.

import { Effect, Option, Schema } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/http"

const MODERN = "2026-07-28"

/** The older versions accepted, newest first; an unknown version offered at `initialize` gets the first. */
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const

const PROTOCOL_VERSION = "io.modelcontextprotocol/protocolVersion"

const CLIENT_CAPABILITIES = "io.modelcontextprotocol/clientCapabilities"

const SERVER_INFO = "io.modelcontextprotocol/serverInfo"

const Params = Schema.JsonObject

type Params = typeof Params.Type

const Message = Schema.fromJsonString(
  Schema.Struct({
    jsonrpc: Schema.Literal("2.0"),
    id: Schema.optional(Schema.Union([Schema.String, Schema.Finite])),
    method: Schema.String,
    params: Schema.optional(Params)
  })
)

const decodeMessage = Schema.decodeUnknownOption(Message)

const Discovery = Schema.Struct({
  result: Schema.Struct({
    capabilities: Params,
    instructions: Schema.optional(Schema.String),
    _meta: Schema.Struct({ [SERVER_INFO]: Schema.Json })
  })
})

const decodeDiscovery = Schema.decodeUnknownOption(Discovery)

const isParams = Schema.is(Params)

const isLegacyVersion = (version: Schema.Json | undefined): version is (typeof LEGACY_VERSIONS)[number] =>
  LEGACY_VERSIONS.some((legacy) => legacy === version)

const reply = (id: string | number, result: Params) => HttpServerResponse.jsonUnsafe({ jsonrpc: "2.0", id, result })

/** The 2026-07-28 routing headers for a request: `Mcp-Name` is its `name` (a resource read's `uri`), where it has one. */
const routing = (method: string, params: Params) => {
  const name = method === "resources/read" ? params.uri : params.name

  return {
    "mcp-protocol-version": MODERN,
    "mcp-method": method,
    ...(typeof name === "string"
      ? {
          "mcp-name": /^[\t\x20-\x7e]*$/.test(name)
            ? name
            : `=?base64?${btoa(String.fromCharCode(...new TextEncoder().encode(name)))}?=`
        }
      : {})
  }
}

/** Old clients get no notifications (no stream to send them on), so no capability promises one (logging included). */
const withoutNotifications = (capabilities: Params): Params =>
  Object.fromEntries(
    Object.entries(capabilities)
      .filter(([key]) => key !== "logging")
      .map(([key, value]) => [
        key,
        isParams(value)
          ? Object.fromEntries(Object.entries(value).filter(([flag]) => flag !== "listChanged" && flag !== "subscribe"))
          : value
      ])
  )

/**
 * Wraps a 2026-07-28 MCP endpoint (an `HttpRouter.toHttpEffect` of `McpServer.layerHttp`) so older clients work too.
 * A POST without the 2026-07-28 `MCP-Protocol-Version` header and without request metadata is an older client's:
 * `initialize` is answered from the server's own `server/discover`, with the version the client offered when it's one
 * of `LEGACY_VERSIONS`; notifications (`notifications/initialized`) get 202 and `ping` an empty result; every other
 * request gets the 2026-07-28 headers and request metadata (empty client capabilities, merged into whatever `_meta`
 * the client sent, so a payment credential still arrives) and goes to the endpoint as is.
 * Everything else (2026-07-28 requests, GET, DELETE, batches) reaches the endpoint unchanged. Reading the body can
 * fail as the request's `HttpServerError`, and the discovery's as an `HttpClientError`.
 */
export const withLegacyClients = <A extends HttpServerResponse.HttpServerResponse | Response, E, R>(
  endpoint: Effect.Effect<A, E, R>
) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const source = request.source

    if (
      request.method !== "POST" ||
      request.headers["mcp-protocol-version"] === MODERN ||
      !(source instanceof Request)
    ) {
      return yield* endpoint
    }

    const body = yield* request.text

    const forward = (text: string, headers: Record<string, string>) => {
      const forwarded = new Request(source, {
        body: text,
        headers: { ...Object.fromEntries(source.headers), ...headers }
      })

      return Effect.provideService(endpoint, HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(forwarded))
    }

    const decoded = decodeMessage(body)

    if (Option.isNone(decoded)) return yield* forward(body, {})
    const message = decoded.value
    const params = message.params ?? {}
    const meta = isParams(params._meta) ? params._meta : {}

    if (PROTOCOL_VERSION in meta) return yield* forward(body, {})

    if (message.id === undefined) return HttpServerResponse.empty({ status: 202 })

    if (message.method === "ping") return reply(message.id, {})

    const modern = (method: string, rest: Params) =>
      forward(
        JSON.stringify({
          jsonrpc: "2.0",
          id: message.id,
          method,
          params: { ...rest, _meta: { ...meta, [PROTOCOL_VERSION]: MODERN, [CLIENT_CAPABILITIES]: {} } }
        }),
        routing(method, rest)
      )

    if (message.method !== "initialize") return yield* modern(message.method, params)

    const discovered = yield* modern("server/discover", {})

    const json = yield* HttpServerResponse.toClientResponse(
      discovered instanceof Response ? HttpServerResponse.fromWeb(discovered) : discovered
    ).json

    const discovery = decodeDiscovery(json)

    if (Option.isNone(discovery)) return yield* Effect.die(new Error(`server/discover failed: ${JSON.stringify(json)}`))
    const { capabilities, instructions, _meta } = discovery.value.result

    return reply(message.id, {
      protocolVersion: isLegacyVersion(params.protocolVersion) ? params.protocolVersion : LEGACY_VERSIONS[0],
      capabilities: withoutNotifications(capabilities),
      serverInfo: _meta[SERVER_INFO],
      ...(instructions === undefined ? {} : { instructions })
    })
  })
