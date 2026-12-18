// The dev stack's MCP trace, for the host e2es (e2e/bloodwork-hosts.ts): every request to the MCP host, kept in this
// isolate's memory, read at `GET /dev/trace?since=<ms>`. Only under `alchemy dev` (src/index.ts gates both). It keeps
// the JSON-RPC method, the tool, its arguments' keys (never their values: no names, emails, tests or results) and the
// caller's user agent, so a run can say which host called what, and when.
import { Clock, Effect, Option, Schema } from "effect"

export interface TraceEntry {
  readonly at: number
  readonly userAgent: string
  readonly method: string
  readonly tool: string | null
  readonly argumentKeys: ReadonlyArray<string>
}

const LIMIT = 5000

const entries: Array<TraceEntry> = []

/** The parts of a JSON-RPC request the trace keeps; anything else (a batch, a notification without params) keeps less. */
const RpcCall = Schema.Struct({
  method: Schema.optional(Schema.String),
  params: Schema.optional(
    Schema.Struct({
      name: Schema.optional(Schema.String),
      arguments: Schema.optional(Schema.Record(Schema.String, Schema.Unknown))
    })
  )
})

/** Records one MCP request; reads a clone, so the server still gets the body. A body that isn't JSON keeps less. */
export const traceMcp = Effect.fn("trace.traceMcp")(function* (request: Request) {
  const body: unknown =
    request.method === "POST"
      ? yield* Effect.tryPromise(() => request.clone().json()).pipe(Effect.orElseSucceed(() => null))
      : null

  const call = Option.getOrElse(Schema.decodeUnknownOption(RpcCall)(body), (): typeof RpcCall.Type => ({}))

  entries.push({
    at: yield* Clock.currentTimeMillis,
    userAgent: request.headers.get("user-agent") ?? "",
    method: call.method ?? request.method,
    tool: call.params?.name ?? null,
    argumentKeys: Object.keys(call.params?.arguments ?? {})
  })

  if (entries.length > LIMIT) entries.splice(0, entries.length - LIMIT)
})

/** `GET /dev/trace?since=<ms>`: the entries at or after `since` (all of them without it). */
export const traceResponse = (url: URL) => {
  const since = Number(url.searchParams.get("since") ?? 0)

  return Response.json({ entries: entries.filter((entry) => entry.at >= since) })
}
