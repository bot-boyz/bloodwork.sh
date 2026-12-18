// Signed links' tokens: `<expiry>.<HMAC-SHA256("<purpose>:<quoteId>:<subject>:<expiry>")>` under the Worker's
// SIGNING_SECRET (`Tokens`), base64url. The consent link's is bound to the address it was sent to and lasts as long as a
// quote holds (24 hours); the requisition link's 7 days; the results PDF's 90 days in the patient's email and a day from
// get_results, as does the results email's share link (`/results/<id>/share`); the orders page's (`/orders`) is bound
// to the email's hash and lasts an hour.
import { Clock, Config, Context, Effect, Layer, Option, Redacted } from "effect"
import { Base64Url } from "effect/encoding"

const TTL_SECONDS = 24 * 60 * 60

const message = (purpose: string, quoteId: string, subject: string, expiry: string) =>
  new TextEncoder().encode(`${purpose}:${quoteId}:${subject.toLowerCase()}:${expiry}`)

/** base64url (padded or not) as bytes, or none for anything else (what `atob` refuses). */
const base64urlBytes = Option.liftThrowable((text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))
)

/** WebCrypto's HMAC can't fail on a key it imported, so its calls are `Effect.promise`. */
const signWith = (key: CryptoKey) =>
  Effect.fn("Tokens.sign")(function* (purpose: string, quoteId: string, subject: string, ttlSeconds: number) {
    const expiry = String(Math.floor((yield* Clock.currentTimeMillis) / 1000) + ttlSeconds)
    const mac = yield* Effect.promise(() => crypto.subtle.sign("HMAC", key, message(purpose, quoteId, subject, expiry)))

    return `${expiry}.${Base64Url.encode(new Uint8Array(mac))}`
  })

/** A token past its expiry, or whose signature isn't base64url, doesn't verify. */
const verifyWith = (key: CryptoKey) =>
  Effect.fn("Tokens.verify")(function* (
    purpose: string,
    quoteId: string,
    subject: string,
    token: string | null | undefined
  ) {
    const [expiry, signature] = token?.split(".") ?? []

    if (!expiry || !signature || !(Number(expiry) >= (yield* Clock.currentTimeMillis) / 1000)) return false
    const mac = Option.getOrUndefined(base64urlBytes(signature))

    if (!mac) return false

    return yield* Effect.promise(() =>
      crypto.subtle.verify("HMAC", key, mac, message(purpose, quoteId, subject, expiry))
    )
  })

/** Signs and checks tokens with the signing secret's HMAC key, imported once. */
export class Tokens extends Context.Service<
  Tokens,
  { readonly sign: ReturnType<typeof signWith>; readonly verify: ReturnType<typeof verifyWith> }
>()("bloodwork/Tokens") {
  static readonly make = Effect.gen(function* () {
    const secret = yield* Config.Redacted("SIGNING_SECRET")

    const key = yield* Effect.promise(() =>
      crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(Redacted.value(secret)),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
      )
    )

    return { sign: signWith(key), verify: verifyWith(key) }
  })

  /** The Worker's `SIGNING_SECRET`. */
  static readonly layer = Layer.effect(this, this.make)
}

/** When a token stops verifying. */
export const expiryOf = (token: string) => new Date(Number(token.split(".")[0]) * 1000)

const sign = (purpose: string, quoteId: string, subject: string, ttlSeconds: number) =>
  Effect.flatMap(Tokens, (tokens) => tokens.sign(purpose, quoteId, subject, ttlSeconds))

const verify = (purpose: string, quoteId: string, subject: string, token: string | null | undefined) =>
  Effect.flatMap(Tokens, (tokens) => tokens.verify(purpose, quoteId, subject, token))

export const signConsent = (quoteId: string, email: string) => sign("consent", quoteId, email, TTL_SECONDS)

export const verifyConsent = (quoteId: string, email: string, token: string | null | undefined) =>
  verify("consent", quoteId, email, token)

export const signRequisition = (quoteId: string) => sign("requisition", quoteId, "", 7 * TTL_SECONDS)

export const verifyRequisition = (quoteId: string, token: string | null | undefined) =>
  verify("requisition", quoteId, "", token)

/** The results PDF link's token: `days` long (the patient's email: 90; get_results: 1). */
export const signResults = (quoteId: string, days: number) => sign("results", quoteId, "", days * TTL_SECONDS)

export const verifyResults = (quoteId: string, token: string | null | undefined) =>
  verify("results", quoteId, "", token)

/** The token of the results email's link that lets the patient's agent read that order's results: 90 days. */
export const signShare = (quoteId: string) => sign("share", quoteId, "", 90 * TTL_SECONDS)

export const verifyShare = (quoteId: string, token: string | null | undefined) => verify("share", quoteId, "", token)

/** The orders page's token, for the orders of the email whose hash is `emailHash`: an hour long by default. */
export const signOrders = (emailHash: string, ttlSeconds = 60 * 60) => sign("orders", emailHash, "", ttlSeconds)

export const verifyOrders = (emailHash: string, token: string | null | undefined) =>
  verify("orders", emailHash, "", token)
