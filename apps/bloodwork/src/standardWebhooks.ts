// Standard Webhooks signatures (https://github.com/standard-webhooks/standard-webhooks), which Svix uses for Junction's
// webhooks (`svix-*` headers) and MCP's Events extension for our deliveries (`webhook-*` headers):
// `v1,<base64 HMAC-SHA256(secret, "<id>.<timestamp>.<body>")>`, the secret being the bytes after `whsec_` in base64.
// No `cloudflare:workers` here, so the e2es sign with it too.
import { Clock, Effect, Option } from "effect"

/** The fixed secret of Junction's webhook under `alchemy dev` (bindings.ts); the dev seams and the e2es sign with it. */
export const DEV_JUNCTION_WEBHOOK_SECRET = "whsec_ZGV2LWJsb29kd29yay1qdW5jdGlvbi13ZWJob29rcw=="

/** A delivery older (or further ahead) than this is refused, as Svix and the extension recommend. */
const TOLERANCE_SECONDS = 5 * 60

/** `atob`, or none for text that isn't base64. */
const fromBase64 = Option.liftThrowable((text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)))

const secretBytes = (secret: string) =>
  secret.startsWith("whsec_") ? Option.getOrUndefined(fromBase64(secret.slice("whsec_".length))) : undefined

/** Whether `secret` is `whsec_` + base64 of 24 to 64 bytes (the Events extension's rule for a client's secret). */
export const validSecret = (secret: string) => {
  const bytes = secretBytes(secret)

  return bytes !== undefined && bytes.length >= 24 && bytes.length <= 64
}

/**
 * The base64 HMAC of a delivery under `secret`. Every secret signed with is checked first (a client's at subscribe, ours
 * in config), so one that isn't `whsec_` + base64 is a defect; WebCrypto's HMAC can't fail on a key it imported.
 */
const hmac = Effect.fn("standardWebhooks.hmac")(function* (
  secret: string,
  id: string,
  timestamp: string,
  body: string
) {
  const bytes = secretBytes(secret)

  if (!bytes) return yield* Effect.die(new Error("A webhook secret is whsec_ followed by base64"))

  const key = yield* Effect.promise(() =>
    crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  )

  const mac = yield* Effect.promise(() =>
    crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`))
  )

  return btoa(String.fromCharCode(...new Uint8Array(mac)))
})

/** Constant-time comparison of two strings. */
export const same = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let diff = 0

  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)

  return diff === 0
}

/**
 * Whether a delivery is signed with `secret` and fresh: `prefix` is `svix` or `webhook`, the headers' prefix. The
 * signature header may list several space-separated signatures (during a rotation); any `v1` that matches passes.
 */
export const verify = Effect.fn("standardWebhooks.verify")(function* (
  secret: string,
  prefix: "svix" | "webhook",
  headers: Headers,
  body: string
) {
  const id = headers.get(`${prefix}-id`)
  const timestamp = headers.get(`${prefix}-timestamp`)
  const signatures = headers.get(`${prefix}-signature`)

  if (!id || !timestamp || !signatures || !/^\d+$/.test(timestamp)) return false

  if (Math.abs((yield* Clock.currentTimeMillis) / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false
  const expected = yield* hmac(secret, id, timestamp, body)

  return signatures.split(" ").some((signature) => {
    const [version, value] = signature.split(",")

    return version === "v1" && value !== undefined && same(value, expected)
  })
})

/** The three headers that sign `body` now, under `prefix`. */
export const signedHeaders = Effect.fn("standardWebhooks.signedHeaders")(function* (
  secret: string,
  prefix: "svix" | "webhook",
  id: string,
  body: string
) {
  const timestamp = String(Math.floor((yield* Clock.currentTimeMillis) / 1000))

  return {
    [`${prefix}-id`]: id,
    [`${prefix}-timestamp`]: timestamp,
    [`${prefix}-signature`]: `v1,${yield* hmac(secret, id, timestamp, body)}`
  }
})
