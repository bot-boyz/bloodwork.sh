// Stripe for the card price: an Embedded Checkout Session on the quote's page (src/session.ts), refunds (a second
// payment, a cancelled order, an order that couldn't be placed) and the webhook's signature. `Stripe` is the API with
// the secret key from `StripeConfig`: the Worker's `STRIPE_SECRET_KEY`, or the order workflow's own copy on the pool
// (src/orderSteps.ts). Every request pins `API_VERSION`, the release train of the stripe.js the page loads.
import { Clock, Config, Context, Duration, Effect, Layer, Option, Redacted, Schedule, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { same } from "./standardWebhooks.ts"

export const API_VERSION = "2026-08-26.dahlia"

/** What the quote's page loads; its release train matches `API_VERSION`. */
export const STRIPE_JS = "https://js.stripe.com/dahlia/stripe.js"

/** A Stripe request's parameters: scalars, arrays and nested objects. */
type FormValue = string | number | boolean | null | undefined | ReadonlyArray<FormValue> | FormParams

export type FormParams = { readonly [key: string]: FormValue }

/** Stripe's form encoding: nested objects and arrays as `a[b][0]=…`. */
const encode = (params: FormParams | ReadonlyArray<FormValue>, prefix = "", into = new URLSearchParams()) => {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    const name = prefix ? `${prefix}[${key}]` : key

    if (value !== null && typeof value === "object") encode(value, name, into)
    else into.append(name, String(value))
  }

  return into
}

const ErrorBody = Schema.Struct({ error: Schema.Struct({ message: Schema.String }) })

/** Stripe refused a request (`status` is its HTTP status), couldn't be reached (0), or answered unexpectedly (502). */
export class StripeError extends Schema.TaggedError<StripeError>()("StripeError", {
  status: Schema.Finite,
  message: Schema.String
}) {}

export class StripeConfig extends Context.Service<StripeConfig, { readonly secretKey: Redacted.Redacted }>()(
  "bloodwork/StripeConfig"
) {
  static readonly make = Effect.gen(function* () {
    return { secretKey: yield* Config.Redacted("STRIPE_SECRET_KEY") }
  })

  /** The Worker's key (bindings.ts `STRIPE_SECRET_KEY`). */
  static readonly layer = Layer.effect(this, this.make)
}

export const Session = Schema.Struct({
  id: Schema.String,
  client_secret: Schema.NullOr(Schema.String),
  status: Schema.NullOr(Schema.String),
  payment_status: Schema.String,
  client_reference_id: Schema.NullOr(Schema.String),
  amount_total: Schema.NullOr(Schema.Finite),
  customer_details: Schema.NullOr(Schema.Struct({ email: Schema.NullOr(Schema.String) })),
  payment_intent: Schema.NullOr(Schema.Union([Schema.String, Schema.Struct({ id: Schema.String })]))
})

export type Session = typeof Session.Type

const Refund = Schema.Struct({ id: Schema.String, status: Schema.NullOr(Schema.String) })

/** Stripe's API, as the Worker and the order workflow's steps call it. */
export interface StripeClient {
  /** Creates a Checkout Session; the same `idempotencyKey` within 24 hours answers the same session. */
  readonly createSession: (params: FormParams, idempotencyKey: string) => Effect.Effect<Session, StripeError>
  readonly getSession: (id: string) => Effect.Effect<Session, StripeError>
  /** Refunds a PaymentIntent in full, once per `idempotencyKey`; answers the refund's id. */
  readonly refund: (paymentIntent: string, idempotencyKey: string) => Effect.Effect<string, StripeError>
}

/**
 * A keyed request's 409 is the same key still in flight (two tabs of one quote's page asking for its session at once):
 * once the first finishes, Stripe answers its result. Tried again up to 5 times, 400 ms longer apart each time.
 */
const inFlight = Schedule.recurs(5).pipe(
  Schedule.addDelay(({ attempt }) => Effect.succeed(Duration.millis(400 * attempt)))
)

/** Stripe's answer: its body decoded with `schema`, or its error as a `StripeError`. */
const answer = <A>(response: HttpClientResponse.HttpClientResponse, schema: Schema.Codec<A, unknown>, what: string) =>
  Effect.gen(function* () {
    if (response.status >= 400) {
      const body = yield* Effect.option(HttpClientResponse.schemaBodyJson(ErrorBody)(response))
      const message = Option.match(body, { onNone: () => String(response.status), onSome: (b) => b.error.message })

      return yield* new StripeError({ status: response.status, message: `Stripe ${what}: ${message}` })
    }

    return yield* HttpClientResponse.schemaBodyJson(schema)(response).pipe(
      Effect.mapError(
        (error) => new StripeError({ status: 502, message: `Stripe ${what}: unexpected answer: ${error.message}` })
      )
    )
  })

const make = Effect.gen(function* () {
  const { secretKey } = yield* StripeConfig
  const http = yield* HttpClient.HttpClient

  const call = <A>(
    schema: Schema.Codec<A, unknown>,
    method: "GET" | "POST",
    path: string,
    params: FormParams = {},
    idempotencyKey?: string
  ) => {
    const query = encode(params).toString()
    const what = `${method} ${path}`

    const request = HttpClientRequest.make(method)(
      `https://api.stripe.com/v1/${path}${method === "GET" && query ? `?${query}` : ""}`
    ).pipe(
      HttpClientRequest.setHeaders({
        authorization: `Bearer ${Redacted.value(secretKey)}`,
        "stripe-version": API_VERSION,
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {})
      }),
      method === "POST" ? HttpClientRequest.bodyText(query, "application/x-www-form-urlencoded") : (r) => r
    )

    return http.execute(request).pipe(
      Effect.mapError(
        (error) => new StripeError({ status: 0, message: `Stripe ${what}: unreachable: ${error.message}` })
      ),
      Effect.flatMap((response) => answer(response, schema, what)),
      Effect.retry({ schedule: inFlight, while: (error) => error.status === 409 && idempotencyKey !== undefined }),
      Effect.withSpan(`Stripe ${what}`)
    )
  }

  const refund = Effect.fn("Stripe.refund")(function* (paymentIntent: string, idempotencyKey: string) {
    const done = yield* call(Refund, "POST", "refunds", { payment_intent: paymentIntent }, idempotencyKey)

    if (done.status === "failed" || done.status === "canceled") {
      return yield* new StripeError({ status: 502, message: `Stripe's refund ${done.id} is ${done.status}` })
    }

    return done.id
  })

  return {
    createSession: (params, idempotencyKey) => call(Session, "POST", "checkout/sessions", params, idempotencyKey),
    getSession: (id) => call(Session, "GET", `checkout/sessions/${encodeURIComponent(id)}`),
    refund
  } satisfies StripeClient
})

export class Stripe extends Context.Service<Stripe, StripeClient>()("bloodwork/Stripe") {
  /** Needs `StripeConfig` and an `HttpClient`. */
  static readonly make = make

  static readonly layer = Layer.effect(this, this.make)
}

/** A paid session's PaymentIntent id, or undefined while it isn't paid. */
export const paidIntent = (session: Session) => {
  if (session.payment_status !== "paid") return undefined
  const intent = session.payment_intent

  return typeof intent === "string" ? intent : intent?.id
}

/**
 * Splits `total` cents over the tests in proportion to `weights` (each test's lab charge), so each line is that test's
 * share of the price and the lines sum exactly to `total` (largest remainder). Equal shares when there are no weights.
 */
export const shares = (total: number, weights: ReadonlyArray<number>) => {
  const sum = weights.reduce((a, b) => a + b, 0)
  const parts = sum > 0 ? weights : weights.map(() => 1)
  const whole = sum > 0 ? sum : parts.length
  const exact = parts.map((w) => (total * w) / whole)
  const floors = exact.map(Math.floor)
  let left = total - floors.reduce((a, b) => a + b, 0)

  for (const i of exact.map((x, i) => ({ i, r: x - Math.floor(x) })).toSorted((a, b) => b.r - a.r)) {
    if (left === 0) break
    floors[i.i]! += 1
    left -= 1
  }

  return floors
}

// ── webhooks ──────────────────────────────────────────────────────────────────

/** How old a signed delivery may be (Stripe's own libraries allow 5 minutes). */
const TOLERANCE_S = 300

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("")

/** The HMAC-SHA256 of `message` with `secret`, as hex. */
const signature = Effect.fn("stripe.signature")(function* (secret: string, message: string) {
  const encoder = new TextEncoder()

  const key = yield* Effect.promise(() =>
    crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  )

  return hex(yield* Effect.promise(() => crypto.subtle.sign("HMAC", key, encoder.encode(message))))
})

/** Whether `header` (Stripe-Signature: `t=…,v1=…`) signs `payload` with `secret`, recently enough. */
export const verifySignature = Effect.fn("stripe.verifySignature")(function* (
  secret: string,
  header: string,
  payload: string
) {
  const parts = header.split(",").map((part) => {
    const [key = "", value] = part.split("=", 2)

    return [key, value] as const
  })

  const timestamp = Number(parts.find(([k]) => k === "t")?.[1])
  const now = yield* Clock.currentTimeMillis

  if (!Number.isSafeInteger(timestamp) || Math.abs(now / 1000 - timestamp) > TOLERANCE_S) return false
  const expected = yield* signature(secret, `${timestamp}.${payload}`)

  return parts.some(([k, v]) => k === "v1" && v !== undefined && same(v, expected))
})

export const Event = Schema.Struct({
  type: Schema.String,
  data: Schema.Struct({
    object: Schema.Struct({
      id: Schema.String
    })
  })
})
