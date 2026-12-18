// A stand-in for Pirsch's API, served by this Worker at /stand-ins/pirsch under `NODE_ENV=development` only, where
// `alchemy dev` points `PIRSCH_API_URL` (with a stand-in access key), so analytics (src/analytics.ts) run as in
// production and the e2es can read what was sent: every hit and event is kept in memory (one dev isolate) and listed
// at GET /stand-ins/pirsch/requests.

import { Clock, Effect, Option, Schema } from "effect"
import { bodyText } from "./errors.ts"

export const STAND_IN_PIRSCH = "/stand-ins/pirsch"

interface Logged {
  readonly endpoint: string
  readonly authorized: boolean
  readonly body: unknown
  readonly at: string
}

const requests: Array<Logged> = []

/** A hit's or event's body, as JSON; one that isn't (or can't be read) is kept as `undefined`. */
const bodyOf = (request: Request) =>
  bodyText(request).pipe(
    Effect.map((text) => Option.getOrUndefined(Schema.decodeOption(Schema.fromJsonString(Schema.Unknown))(text))),
    Effect.orElseSucceed(() => undefined)
  )

/** Answers `path` (after /stand-ins/pirsch) as Pirsch would. */
export const standInPirsch = Effect.fn("pirschStandIn")(function* (request: Request, path: string) {
  if (request.method === "GET" && path === "/requests") return Response.json(requests)
  const endpoint = /^\/api\/v1\/(hit|event)$/.exec(path)?.[1]

  if (request.method !== "POST" || !endpoint) return new Response("Not found", { status: 404 })
  requests.push({
    endpoint,
    authorized: /^Bearer \S+$/.test(request.headers.get("authorization") ?? ""),
    body: yield* bodyOf(request),
    at: new Date(yield* Clock.currentTimeMillis).toISOString()
  })

  return new Response(null, { status: 200 })
})
