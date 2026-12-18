// MCP events (the Events extension, SEP-3415, `io.modelcontextprotocol/events`) over each quote's event log
// (`quote_events`, src/quotes.ts): `events/list`, `events/poll` and webhooks (`events/subscribe`, `events/unsubscribe`).
// Effect's McpServer has no way to add methods beside its own, so src/index.ts sends `events/*` requests on the MCP host
// here; src/mcp.ts declares the extension in `server/discover`. Stateless like the rest of the server: a poll carries
// its cursor, and subscriptions live in D1.
//
// Every event type takes one argument, `quote_id`: as with the tools, whoever holds a quote's id may read it, so the id
// is the principal (the extension asks for an authenticated one before a webhook). `results.ready` and
// `results.critical` reach a caller only if the patient lets their agent see results (`results_opt_in`): refused when
// they said no, held back until they've said yes. A cursor is the quote's event seq, encoded; polls and webhooks replay
// from it. Webhook deliveries are signed per Standard Webhooks with the subscriber's `whsec_` secret, after the URL
// echoes a verification challenge, and are queued in D1 (`event_deliveries`): sent as events are appended (`announce`
// on the Worker, `deliverEvents` from the order workflow on the pool) and retried by the cron (`redeliver`) up to 5
// tries over about 15 minutes. Workers' fetch reaches only the public internet and never follows our redirects
// (`redirect: "manual"`), which is the delivery-time half of the extension's SSRF rule; the URL is checked at
// subscribe.
import { Cause, Clock, Effect, Option, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { SqlSchema } from "effect/sql"
import { background } from "./background.ts"
import { Database, type Write } from "./database.ts"
import { DevMode } from "./mode.ts"
import { findQuote, type Quote, QUOTE_ID, type QuoteEvent } from "./quotes.ts"
import { signedHeaders, validSecret } from "./standardWebhooks.ts"

export const EVENTS_EXTENSION = "io.modelcontextprotocol/events"

/** Only for callers the patient lets see their results. */
const RESULTS_EVENTS = new Set(["results.ready", "results.critical"])

const PATIENT_OPT_IN =
  "Only if the patient lets you see their results (get_order's consent.results_opt_in), which they can turn on at bloodwork.sh/orders."

const TRACKING =
  "`tracking` is the order's tracking as get_order shows it (steps, the dates results are expected by, each test's status), whether or not the patient shares results."

type Json = string | number | boolean | null | ReadonlyArray<Json> | JsonObject

type JsonObject = { readonly [key: string]: Json }

const object = (properties: JsonObject) => ({
  type: "object",
  properties: { quote_id: { type: "string" }, ...properties },
  required: ["quote_id"]
})

const EVENT_TYPES: ReadonlyArray<{
  readonly name: QuoteEvent["type"]
  readonly description: string
  readonly payload: JsonObject
}> = [
  {
    name: "quote.updated",
    description:
      "The quote changed: tests, lab, time or ZIP (by you or the patient), the patient opened the emailed link, gave consent, or changed whether you may see their results (at bloodwork.sh/orders). `quote` is the quote as get_order shows it, `by` is agent or patient.",
    payload: { by: { type: "string", enum: ["agent", "patient"] }, quote: { type: "object" } }
  },
  {
    name: "consent.given",
    description: "The patient gave consent. `results_opt_in` says whether you may see their results.",
    payload: {
      consented_at: { type: "string", format: "date-time" },
      consents: { type: "object" },
      results_opt_in: { type: "boolean" }
    }
  },
  {
    name: "order.placed",
    description: "The paid order was placed with the lab (Junction's order id).",
    payload: { junction_order_id: { type: "string" } }
  },
  {
    name: "appointment.booked",
    description:
      "The draw is booked: time, center, address, and external_id, the code the patient gives at the front desk.",
    payload: { appointment: { type: "object" } }
  },
  {
    name: "appointment.changed",
    description: "The appointment moved, through reschedule or at the lab.",
    payload: { appointment: { type: "object" } }
  },
  {
    name: "appointment.cancelled",
    description:
      "The lab cancelled the appointment (a center closing, say). The order stands; reschedule with a time from find_slots books another.",
    payload: { appointment: { type: "object" } }
  },
  {
    name: "sample.collected",
    description: `The sample was drawn and is at the lab. ${TRACKING}`,
    payload: { collected_at: { type: "string", format: "date-time" }, tracking: { type: "object" } }
  },
  {
    name: "results.eta_changed",
    description: `The dates results are expected by moved (the lab's estimate is recalculated as it works). \`previous\` has the dates before; when the lab or Junction revised the estimate, \`source\` says who and \`reason\` why. The patient is emailed when the expected date moves later. ${TRACKING}`,
    payload: {
      previous: {
        type: "object",
        properties: {
          expected_on: { type: ["string", "null"], format: "date" },
          latest_on: { type: ["string", "null"], format: "date" }
        }
      },
      source: { type: "string", description: "lab, junction or patient" },
      reason: { type: ["string", "null"] },
      tracking: { type: "object" }
    }
  },
  {
    name: "results.partial",
    description: `The lab reported results for some tests and not yet the rest: \`tracking.tests\` names each test and whether it has results, never a value. ${TRACKING}`,
    payload: { tracking: { type: "object" } }
  },
  {
    name: "results.late",
    description: `The lab's worst-case date (\`tracking.results.latest_on\`) passed without final results; sent once. bloodwork.sh's staff follow up with the lab and the patient is emailed. ${TRACKING}`,
    payload: { days_late: { type: "integer" }, tracking: { type: "object" } }
  },
  {
    name: "order.cancelled",
    description: "The order and its appointment were cancelled, and the payment is being sent back.",
    payload: { refund: { type: "string" } }
  },
  {
    name: "results.ready",
    description: `The lab's final results are in, and the patient has been emailed. Read them with get_results. ${PATIENT_OPT_IN}`,
    payload: { report_status: { type: "string", enum: ["final"] }, reported_at: { type: "string" } }
  },
  {
    name: "results.critical",
    description: `The lab flagged a critical result, ahead of the full report: each flagged marker's name, LOINC and the flag, never its value. The physician who signed the order contacts the patient. ${PATIENT_OPT_IN}`,
    payload: {
      markers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            loinc: { type: ["string", "null"] },
            interpretation: { type: "string", enum: ["critical"] }
          }
        }
      }
    }
  }
]

const INPUT_SCHEMA = {
  type: "object",
  properties: { quote_id: { type: "string", pattern: QUOTE_ID.source, description: "The quote's id, from quote." } },
  required: ["quote_id"],
  additionalProperties: false
}

/** How long a poller should wait between polls with nothing more to read. */
const NEXT_POLL_MS = 30_000

const MINUTE = 60_000

const DAY = 24 * 60 * MINUTE

/** Webhook TTLs: a day unless asked otherwise, granted between a minute and 30 days (no expiry isn't granted). */
const TTL = { default: DAY, min: MINUTE, max: 30 * DAY }

/** Minutes before each retry of a failed delivery; the fifth failure gives up. */
const BACKOFF_MINUTES = [1, 2, 4, 8]

// ── JSON-RPC ──────────────────────────────────────────────────────────────────

/** A JSON-RPC error answer, with the extension's codes. */
class RpcFailure extends Schema.TaggedError<RpcFailure>()("RpcFailure", {
  code: Schema.Finite,
  message: Schema.String,
  data: Schema.optionalKey(Schema.Record(Schema.String, Schema.String))
}) {}

const invalidParams = (message: string) => new RpcFailure({ code: -32602, message })

const notFound = (kind: "event" | "subscription", message: string) =>
  new RpcFailure({ code: -32023, message, data: { kind } })

const forbidden = (reason: string) => new RpcFailure({ code: -32024, message: reason, data: { reason } })

const callbackFailed = (reason: string) =>
  new RpcFailure({ code: -32027, message: `The webhook URL didn't pass verification (${reason}).`, data: { reason } })

const NonNegative = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

const Subscription = {
  name: Schema.String,
  arguments: Schema.Struct({ quote_id: Schema.String.check(Schema.isPattern(QUOTE_ID)) }),
  cursor: Schema.optional(Schema.NullOr(Schema.String)),
  maxAgeMs: Schema.optional(Schema.NullOr(NonNegative))
}

const PollParams = Schema.Struct({
  ...Subscription,
  maxEvents: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))))
})

const SubscribeParams = Schema.Struct({
  ...Subscription,
  delivery: Schema.Struct({
    mode: Schema.optional(Schema.Literal("webhook")),
    url: Schema.String,
    secret: Schema.String
  }),
  ttlMs: Schema.optional(Schema.NullOr(NonNegative))
})

const UnsubscribeParams = Schema.Struct({
  name: Schema.String,
  arguments: Subscription.arguments,
  delivery: Schema.Struct({ url: Schema.String })
})

const RpcRequest = Schema.Struct({
  jsonrpc: Schema.Literal("2.0"),
  id: Schema.Union([Schema.String, Schema.Finite]),
  method: Schema.String,
  params: Schema.optional(Schema.Unknown)
})

type RpcRequest = typeof RpcRequest.Type

/** The request's params as `schema` decodes them, or InvalidParams. */
const paramsOf = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S, message: RpcRequest) =>
  Schema.decodeUnknownEffect(schema)(message.params ?? {}).pipe(
    Effect.mapError((error) => invalidParams(error.message))
  )

/** Whether `name`'s events are kept from the quote's agent: results, until the patient has said yes. */
const withheld = (name: string, quote: Quote | undefined) => RESULTS_EVENTS.has(name) && quote?.results_opt_in !== true

/** The quote an event subscription names, which the caller holds; a results event needs the patient's opt-in. */
const principal = Effect.fn("events.principal")(function* (name: string, quoteId: string) {
  if (!EVENT_TYPES.some((type) => type.name === name)) {
    return yield* notFound("event", `There's no event ${name}. events/list has them all.`)
  }

  const quote = yield* findQuote(quoteId)

  if (!quote) return yield* forbidden("No such quote.")

  if (RESULTS_EVENTS.has(name) && quote.results_opt_in === false) {
    return yield* forbidden(
      "The patient chose not to share their results with you. They can share them at bloodwork.sh/orders."
    )
  }

  return quote
})

// ── rows ──────────────────────────────────────────────────────────────────────

const EventRow = Schema.Struct({
  seq: Schema.Finite,
  type: Schema.String,
  data: Schema.String,
  created_at: Schema.String
})

type EventRow = typeof EventRow.Type

const SubscriptionRow = Schema.Struct({
  id: Schema.String,
  quote_id: Schema.String,
  name: Schema.String,
  url: Schema.String,
  secret: Schema.String,
  last_seq: Schema.Finite,
  refresh_before: Schema.String,
  last_delivery_at: Schema.NullOr(Schema.String),
  last_error: Schema.NullOr(Schema.String),
  failed_since: Schema.NullOr(Schema.String)
})

const DueRow = Schema.Struct({
  ...EventRow.fields,
  webhook_id: Schema.String,
  subscription_id: Schema.String,
  attempts: Schema.Finite,
  next_attempt_at: Schema.String,
  url: Schema.String,
  secret: Schema.String
})

type DueRow = typeof DueRow.Type

const Seq = Schema.Struct({ seq: Schema.Finite })

/** A row this module's own queries answer always decodes, so one that doesn't is a defect. */
const rowsOf = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S, rows: ReadonlyArray<unknown>) =>
  Schema.decodeUnknownEffect(Schema.Array(schema))(rows).pipe(Effect.orDie)

// ── cursors ───────────────────────────────────────────────────────────────────

const base64url = (text: string) => btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")

/** `atob`, or the empty string for text that isn't base64 (which no cursor decodes to). */
const unbase64 = (text: string) => Option.getOrElse(Option.liftThrowable(atob)(text), () => "")

const encodeCursor = (quoteId: string, seq: number) => base64url(`${quoteId}:${seq}`)

const decodeCursor = (quoteId: string, cursor: string) => {
  const [owner, seq] = unbase64(cursor.replaceAll("-", "+").replaceAll("_", "/")).split(":")

  if (owner !== quoteId || !seq || !/^\d+$/.test(seq)) {
    return Effect.fail(invalidParams("That cursor isn't one of this quote's."))
  }

  return Effect.succeed(Number(seq))
}

const headSeq =
  (quoteId: string): Write =>
  (sql) =>
    sql`SELECT COALESCE(MAX(seq), 0) AS seq FROM quote_events WHERE quote_id = ${quoteId}`

/** The quote's latest event seq. */
const head = Effect.fn("events.head")(function* (quoteId: string) {
  const [row] = yield* rowsOf(Seq, yield* headSeq(quoteId)(yield* Database))

  return row?.seq ?? 0
})

const occurrence = (quoteId: string, row: EventRow) => ({
  eventId: `${quoteId}.${row.seq}`,
  name: row.type,
  timestamp: row.created_at,
  // SAFETY: every event's data is a JSON object (appendEvent stringifies a `QuoteEvent`'s data).
  data: { quote_id: quoteId, ...(JSON.parse(row.data) as object) }
})

const Skipped = Schema.Struct({ seq: Schema.Finite, n: Schema.Finite })

/**
 * Where replay starts: after `cursor`, but not before `maxAgeMs` ago; `truncated` when events of `name` were skipped
 * for being older.
 */
const replayFrom = Effect.fn("events.replayFrom")(function* (
  quoteId: string,
  name: string,
  cursor: string,
  maxAgeMs: number | null | undefined
) {
  const after = yield* decodeCursor(quoteId, cursor)

  if (maxAgeMs === null || maxAgeMs === undefined) return { after, truncated: false }
  const floor = new Date((yield* Clock.currentTimeMillis) - maxAgeMs).toISOString()
  const sql = yield* Database

  const [skipped] = yield* rowsOf(
    Skipped,
    yield* sql`SELECT COALESCE(MAX(seq), 0) AS seq, COUNT(CASE WHEN type = ${name} THEN 1 END) AS n FROM quote_events
     WHERE quote_id = ${quoteId} AND seq > ${after} AND created_at < ${floor}`
  )

  return { after: Math.max(after, skipped?.seq ?? 0), truncated: (skipped?.n ?? 0) > 0 }
})

// ── events/list and events/poll ───────────────────────────────────────────────

const list = () => ({
  events: EVENT_TYPES.map((type) => ({
    name: type.name,
    description: type.description,
    delivery: ["poll", "webhook"],
    inputSchema: INPUT_SCHEMA,
    payloadSchema: object(type.payload)
  }))
})

/**
 * The events of `name` after the cursor (none without one: it starts at the head). Found and head are read in one
 * batch, one transaction, so the head can't pass an event the first statement didn't see. Results wait for the
 * patient's yes (before consent there are none to hold back).
 */
const poll = Effect.fn("events.poll")(function* ({
  name,
  arguments: args,
  cursor,
  maxAgeMs,
  maxEvents
}: typeof PollParams.Type) {
  const quote = yield* principal(name, args.quote_id)

  if (cursor === null || cursor === undefined) {
    return {
      events: [],
      cursor: encodeCursor(quote.id, yield* head(quote.id)),
      truncated: false,
      hasMore: false,
      nextPollMs: NEXT_POLL_MS
    }
  }

  const { after, truncated } = yield* replayFrom(quote.id, name, cursor, maxAgeMs)
  const limit = Math.min(maxEvents ?? 50, 100)
  const sql = yield* Database

  const [found, heads] = yield* sql.batch([
    sql`SELECT seq, type, data, created_at FROM quote_events WHERE quote_id = ${quote.id} AND type = ${name} AND seq > ${after} ORDER BY seq LIMIT ${limit + 1}`,
    headSeq(quote.id)(sql)
  ])

  const rows = withheld(name, quote) ? [] : yield* rowsOf(EventRow, found)
  const [last] = yield* rowsOf(Seq, heads)
  const hasMore = rows.length > limit
  const events = rows.slice(0, limit)

  return {
    events: events.map((row) => occurrence(quote.id, row)),
    cursor: encodeCursor(quote.id, hasMore ? events.at(-1)!.seq : (last?.seq ?? after)),
    truncated,
    hasMore,
    nextPollMs: NEXT_POLL_MS
  }
})

// ── webhooks ──────────────────────────────────────────────────────────────────

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/

const parseUrl = Option.liftThrowable((raw: string) => new URL(raw))

/** Why a callback URL can't be used, or undefined: https to a public host (loopback over http too, under `dev`). */
const callbackProblem = (raw: string, dev: boolean) => {
  const parsed = parseUrl(raw)

  if (Option.isNone(parsed)) return "delivery.url isn't a URL."
  const url = parsed.value
  const host = url.hostname
  const loopback = host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]"

  if (dev && loopback) return undefined

  if (url.protocol !== "https:") return "delivery.url must be https."

  if (url.username || url.password) return "delivery.url can't carry credentials."
  const [, a, b] = IPV4.exec(host)?.map(Number) ?? []

  const privateV4 =
    a !== undefined &&
    b !== undefined &&
    (a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168))

  if (loopback || privateV4 || host.startsWith("[")) return "delivery.url must name a public host."

  return undefined
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")

/** A subscription's id: a hash of its key (the quote, the URL, the event and its arguments). */
const subscriptionId = Effect.fn("events.subscriptionId")(function* (quoteId: string, url: string, name: string) {
  const key = JSON.stringify([quoteId, url, name, { quote_id: quoteId }])
  const digest = yield* Effect.promise(() => crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))

  return `sub_${hex(new Uint8Array(digest).slice(0, 16))}`
})

const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)))

/**
 * One signed POST to a subscriber, within 5 seconds and never following a redirect; a failure to connect is
 * categorised as the extension's `lastError`s are.
 */
const post = Effect.fn("events.post")(function* (
  url: string,
  secret: string,
  subscription: string,
  webhookId: string,
  body: string
) {
  const headers = yield* signedHeaders(secret, "webhook", webhookId, body)

  const request = HttpClientRequest.post(url).pipe(
    HttpClientRequest.setHeaders({ "x-mcp-subscription-id": subscription, ...headers }),
    HttpClientRequest.bodyText(body, "application/json")
  )

  return yield* (yield* HttpClient.HttpClient).execute(request).pipe(
    Effect.timeout("5 seconds"),
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
    Effect.map((response) => ({ ok: true as const, response })),
    Effect.catch((error) =>
      Effect.succeed({
        ok: false as const,
        error: Cause.isTimeoutError(error) ? "timeout" : "connection_refused"
      })
    )
  )
})

const Challenge = Schema.Struct({ challenge: Schema.Unknown })

/** The verification handshake: the URL must echo a fresh challenge from a POST signed with its secret. */
const verifyEndpoint = Effect.fn("events.verifyEndpoint")(function* (
  url: string,
  secret: string,
  subscription: string
) {
  const challenge = randomHex(16)

  const sent = yield* post(
    url,
    secret,
    subscription,
    `msg_verification_${randomHex(12)}`,
    JSON.stringify({ type: "verification", challenge })
  )

  if (!sent.ok) return yield* callbackFailed(sent.error)
  const echoed = yield* Effect.option(sent.response.json)
  const answered = Option.flatMap(echoed, Schema.decodeUnknownOption(Challenge))

  if (
    sent.response.status < 200 ||
    sent.response.status >= 300 ||
    Option.isNone(answered) ||
    answered.value.challenge !== challenge
  ) {
    return yield* callbackFailed("challenge_failed")
  }
})

const Pending = Schema.Struct({ seq: Schema.NullOr(Schema.Finite) })

/**
 * The subscription's safe cursor: `seq`, unless a delivery before `upTo` is still pending, then just before the oldest
 * such. An event's own payload counts only the deliveries before it (`upTo` = its seq); a subscribe answer counts all
 * it has queued.
 */
const watermark = Effect.fn("events.watermark")(function* (subscription: string, seq: number, upTo = seq + 1) {
  const sql = yield* Database

  const [pending] = yield* rowsOf(
    Pending,
    yield* sql`SELECT MIN(seq) AS seq FROM event_deliveries
     WHERE subscription_id = ${subscription} AND seq < ${upTo} AND delivered_at IS NULL AND abandoned_at IS NULL`
  )

  return pending?.seq == null ? seq : pending.seq - 1
})

/**
 * Subscribes the URL to `name`'s events of the quote. An existing subscription gets its new secret and TTL; a new one's
 * URL is verified once per quote and URL, and a cursor in the past replays what came after it.
 */
const subscribe = Effect.fn("events.subscribe")(function* ({
  name,
  arguments: args,
  cursor,
  maxAgeMs,
  delivery,
  ttlMs
}: typeof SubscribeParams.Type) {
  const quote = yield* principal(name, args.quote_id)
  const problem = callbackProblem(delivery.url, yield* DevMode)

  if (problem) return yield* invalidParams(problem)

  if (!validSecret(delivery.secret)) {
    return yield* invalidParams("delivery.secret must be whsec_ followed by the base64 of 24 to 64 random bytes.")
  }

  const id = yield* subscriptionId(quote.id, delivery.url, name)
  const now = new Date(yield* Clock.currentTimeMillis)
  const suggested = ttlMs === undefined ? TTL.default : ttlMs === null ? TTL.max : ttlMs
  const refreshBefore = new Date(now.getTime() + Math.min(Math.max(suggested, TTL.min), TTL.max)).toISOString()
  const sql = yield* Database

  const existing = yield* SqlSchema.findOneOption({
    Request: Schema.String,
    Result: SubscriptionRow,
    execute: (key) => sql`SELECT * FROM event_subscriptions WHERE id = ${key}`
  })(id).pipe(Effect.catchTag("SchemaError", Effect.die))

  if (Option.isSome(existing)) {
    const found = existing.value
    yield* sql`UPDATE event_subscriptions SET secret = ${delivery.secret}, refresh_before = ${refreshBefore}, updated_at = ${now.toISOString()} WHERE id = ${id}`
    yield* announce(quote.id)

    return {
      id,
      refreshBefore,
      cursor: encodeCursor(quote.id, yield* watermark(id, found.last_seq)),
      truncated: false,
      deliveryStatus: {
        active: true,
        lastDeliveryAt: found.last_delivery_at,
        lastError: found.last_error,
        ...(found.failed_since ? { failedSince: found.failed_since } : {})
      }
    }
  }

  const verified = yield* sql`SELECT 1 FROM event_subscriptions WHERE quote_id = ${quote.id} AND url = ${delivery.url}`

  if (verified.length === 0) yield* verifyEndpoint(delivery.url, delivery.secret, id)

  const start =
    cursor === null || cursor === undefined
      ? { after: yield* head(quote.id), truncated: false }
      : yield* replayFrom(quote.id, name, cursor, maxAgeMs)

  yield* sql`INSERT INTO event_subscriptions (id, quote_id, name, url, secret, last_seq, verified_at, refresh_before, created_at,
       updated_at) VALUES (${id}, ${quote.id}, ${name}, ${delivery.url}, ${delivery.secret}, ${start.after}, ${now.toISOString()}, ${refreshBefore}, ${now.toISOString()}, ${now.toISOString()})`
  yield* announce(quote.id)

  return { id, refreshBefore, cursor: encodeCursor(quote.id, start.after), truncated: start.truncated }
})

const unsubscribe = Effect.fn("events.unsubscribe")(function* ({
  name,
  arguments: args,
  delivery
}: typeof UnsubscribeParams.Type) {
  const quote = yield* principal(name, args.quote_id)
  const id = yield* subscriptionId(quote.id, delivery.url, name)
  const sql = yield* Database

  const [, removed] = yield* sql.batch([
    sql`DELETE FROM event_deliveries WHERE subscription_id = ${id}`,
    sql`DELETE FROM event_subscriptions WHERE id = ${id} RETURNING id`
  ])

  if (removed.length === 0) return yield* notFound("subscription", "There's no such subscription.")

  return {}
})

/**
 * One delivery attempt: claimed for a minute first, so two runs never send it at once. 410 Gone and 413 Payload Too
 * Large aren't retried, nor a fifth failure.
 */
const attempt = Effect.fn("events.attempt")(function* (quoteId: string, row: DueRow) {
  const now = yield* Clock.currentTimeMillis
  const sql = yield* Database

  const claimed = yield* sql`UPDATE event_deliveries SET next_attempt_at = ${new Date(now + MINUTE).toISOString()}
     WHERE webhook_id = ${row.webhook_id} AND next_attempt_at = ${row.next_attempt_at} AND delivered_at IS NULL AND abandoned_at IS NULL
     RETURNING webhook_id`

  if (claimed.length === 0) return

  const body = JSON.stringify({
    ...occurrence(quoteId, row),
    cursor: encodeCursor(quoteId, yield* watermark(row.subscription_id, row.seq, row.seq))
  })

  const sent = yield* post(row.url, row.secret, row.subscription_id, row.webhook_id, body)
  const at = new Date(yield* Clock.currentTimeMillis).toISOString()
  const status = sent.ok ? sent.response.status : 0

  if (sent.ok && status >= 200 && status < 300) {
    yield* sql.batch([
      sql`UPDATE event_deliveries SET delivered_at = ${at}, attempts = attempts + 1 WHERE webhook_id = ${row.webhook_id}`,
      sql`UPDATE event_subscriptions SET last_delivery_at = ${at}, last_error = NULL, failed_since = NULL WHERE id = ${row.subscription_id}`
    ])

    return
  }

  const error = sent.ok ? (status >= 500 ? "http_5xx" : "http_4xx") : sent.error
  const tries = row.attempts + 1
  const giveUp = status === 410 || status === 413 || tries > BACKOFF_MINUTES.length
  const next = new Date(now + (BACKOFF_MINUTES[tries - 1] ?? 0) * MINUTE).toISOString()

  yield* sql.batch([
    sql`UPDATE event_deliveries SET attempts = ${tries}, next_attempt_at = ${next}, abandoned_at = ${giveUp ? at : null} WHERE webhook_id = ${row.webhook_id}`,
    sql`UPDATE event_subscriptions SET last_error = ${error}, failed_since = COALESCE(failed_since, ${at}) WHERE id = ${row.subscription_id}`
  ])
})

/**
 * Queues the quote's new events for its live webhook subscriptions, then sends whatever is due, one at a time so a
 * quote's events reach each subscriber in seq order. Never fails: a failure is logged, and the cron picks it up.
 */
export const deliverEvents = Effect.fn("events.deliverEvents")(
  function* (quoteId: string) {
    const now = new Date(yield* Clock.currentTimeMillis).toISOString()
    const sql = yield* Database

    const subscriptions = yield* rowsOf(
      SubscriptionRow,
      yield* sql`SELECT * FROM event_subscriptions WHERE quote_id = ${quoteId} AND refresh_before > ${now}`
    )

    if (subscriptions.length === 0) return
    const [quote, upTo] = yield* Effect.all([findQuote(quoteId), head(quoteId)], { concurrency: "unbounded" })

    yield* sql.batch([
      ...subscriptions
        .filter((s) => !withheld(s.name, quote))
        .map(
          (s) =>
            sql`INSERT OR IGNORE INTO event_deliveries (webhook_id, subscription_id, quote_id, seq, attempts, next_attempt_at)
             SELECT 'msg_' || lower(hex(randomblob(16))), ${s.id}, quote_id, seq, 0, ${now} FROM quote_events
             WHERE quote_id = ${quoteId} AND type = ${s.name} AND seq > ${s.last_seq} AND seq <= ${upTo}`
        ),
      ...subscriptions.map(
        (s) => sql`UPDATE event_subscriptions SET last_seq = MAX(last_seq, ${upTo}) WHERE id = ${s.id}`
      )
    ])

    const due = yield* rowsOf(
      DueRow,
      yield* sql`SELECT d.webhook_id, d.subscription_id, d.seq, d.attempts, d.next_attempt_at, s.url, s.secret, e.type, e.data,
         e.created_at
       FROM event_deliveries d
       JOIN event_subscriptions s ON s.id = d.subscription_id
       JOIN quote_events e ON e.quote_id = d.quote_id AND e.seq = d.seq
       WHERE d.quote_id = ${quoteId} AND d.delivered_at IS NULL AND d.abandoned_at IS NULL AND d.next_attempt_at <= ${now}
       ORDER BY d.seq`
    )

    yield* Effect.forEach(due, (row) => attempt(quoteId, row), { discard: true })
  },
  (effect, quoteId) =>
    Effect.catchCause(effect, (cause) =>
      Effect.logError(`quote ${quoteId}: events weren't delivered`, Cause.squash(cause))
    )
)

/** Delivers the quote's new events after the Worker's response (the Worker's appends). */
export const announce = (quoteId: string) => background(`quote ${quoteId}: events`, deliverEvents(quoteId))

/**
 * The cron: drops subscriptions a day past their TTL, then delivers for every quote with a delivery due or an event
 * not yet queued (one appended where delivery failed), one quote at a time, which bounds the sweep's outbound webhooks.
 */
export const redeliver = Effect.fn("events.redeliver")(function* () {
  const now = yield* Clock.currentTimeMillis
  const at = new Date(now).toISOString()
  const lapsed = new Date(now - DAY).toISOString()
  const sql = yield* Database

  yield* sql.batch([
    sql`DELETE FROM event_deliveries WHERE subscription_id IN (SELECT id FROM event_subscriptions WHERE refresh_before < ${lapsed})`,
    sql`DELETE FROM event_subscriptions WHERE refresh_before < ${lapsed}`
  ])

  const results = yield* rowsOf(
    Schema.Struct({ quote_id: Schema.String }),
    yield* sql`SELECT quote_id FROM event_deliveries
     WHERE delivered_at IS NULL AND abandoned_at IS NULL AND next_attempt_at <= ${at}
     UNION
     SELECT s.quote_id FROM event_subscriptions s
     WHERE s.refresh_before > ${at}
       AND s.last_seq < (SELECT COALESCE(MAX(seq), 0) FROM quote_events e WHERE e.quote_id = s.quote_id)
     LIMIT 100`
  )

  yield* Effect.forEach(results, ({ quote_id }) => deliverEvents(quote_id), { discard: true })

  return results.length
})

// ── the requests ──────────────────────────────────────────────────────────────

/** `events/*` methods that name an event, so carry it in `Mcp-Name`. */
const NAMED = new Set(["events/poll", "events/subscribe", "events/unsubscribe"])

const Named = Schema.Struct({ name: Schema.String })

type RpcAnswer =
  | { readonly result: object }
  | { readonly error: { readonly code: number; readonly message: string; readonly data?: RpcFailure["data"] } }

const answer = (id: RpcRequest["id"] | null, body: RpcAnswer, status = 200) =>
  Response.json({ jsonrpc: "2.0", id, ...body }, { status, headers: { "cache-control": "no-store" } })

const handle = Effect.fn("events.handle")(function* (message: RpcRequest) {
  switch (message.method) {
    case "events/list":
      return list()
    case "events/poll":
      return yield* poll(yield* paramsOf(PollParams, message))
    case "events/subscribe":
      return yield* subscribe(yield* paramsOf(SubscribeParams, message))
    case "events/unsubscribe":
      return yield* unsubscribe(yield* paramsOf(UnsubscribeParams, message))
    default:
      return yield* new RpcFailure({ code: -32601, message: `Method not found: ${message.method}` })
  }
})

/**
 * An `events/*` JSON-RPC request to the MCP host (src/index.ts routes them here by their `Mcp-Method` header): the
 * result, or a JSON-RPC error; headers that don't match the body are a 400, and anything else that fails is -32603.
 */
export const eventsRequest = Effect.fn("events.eventsRequest")(function* (request: Request) {
  const body = yield* Effect.tryPromise(() => request.json()).pipe(Effect.orElseSucceed(() => undefined))
  const decoded = Schema.decodeUnknownOption(RpcRequest)(body)

  if (Option.isNone(decoded)) {
    return answer(null, { error: { code: -32600, message: "Send one JSON-RPC 2.0 request." } }, 400)
  }

  const message = decoded.value
  const name = Option.getOrUndefined(Schema.decodeUnknownOption(Named)(message.params))?.name

  if (
    request.headers.get("mcp-method") !== message.method ||
    (NAMED.has(message.method) && request.headers.get("mcp-name") !== name)
  ) {
    return answer(
      message.id,
      { error: { code: -32020, message: "The Mcp-Method and Mcp-Name headers must match the request." } },
      400
    )
  }

  return yield* handle(message).pipe(
    Effect.map((result) => answer(message.id, { result: { resultType: "complete", ...result } })),
    Effect.catchTag("RpcFailure", (error) =>
      Effect.succeed(answer(message.id, { error: { code: error.code, message: error.message, data: error.data } }))
    ),
    Effect.catchCause((cause) =>
      Effect.as(
        Effect.logError(`${message.method} failed`, Cause.squash(cause)),
        answer(message.id, { error: { code: -32603, message: "Something went wrong on our side; try again shortly." } })
      )
    )
  )
})
