// The patient's email as a stable key: HMAC-SHA256 of the normalized email under EMAIL_HASH_SECRET (`EmailHash`), so
// the orders page (src/ordersPage.ts) finds every quote of one inbox without storing a second copy of the address.
import { Config, Context, Effect, Layer, Redacted } from "effect"
import { Hex } from "effect/encoding"

const GMAIL = new Set(["gmail.com", "googlemail.com"])

/** Lowercased, without a `+tag`, and for Gmail without dots, so one inbox is one email. */
export const normalizeEmail = (email: string) => {
  const address = email.trim().toLowerCase()
  const at = address.lastIndexOf("@")
  const domain = address.slice(at + 1)
  const local = address.slice(0, at).split("+")[0] ?? ""

  return GMAIL.has(domain) ? `${local.replaceAll(".", "")}@gmail.com` : `${local}@${domain}`
}

/** HMAC-SHA256 under EMAIL_HASH_SECRET, in hex; WebCrypto's HMAC can't fail on a key it imported. */
export class EmailHash extends Context.Service<
  EmailHash,
  { readonly hmac: (message: string) => Effect.Effect<string> }
>()("bloodwork/EmailHash") {
  static readonly make = Effect.gen(function* () {
    const secret = yield* Config.Redacted("EMAIL_HASH_SECRET")

    const key = yield* Effect.promise(() =>
      crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(Redacted.value(secret)),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      )
    )

    return {
      hmac: (message: string) =>
        Effect.map(
          Effect.promise(() => crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message))),
          (mac) => Hex.encode(new Uint8Array(mac))
        ).pipe(Effect.withSpan("EmailHash.hmac"))
    }
  })

  /** The Worker's `EMAIL_HASH_SECRET`. */
  static readonly layer = Layer.effect(this, this.make)
}

/** HMAC-SHA256 of `message` under EMAIL_HASH_SECRET, in hex. */
export const hmac = (message: string) => Effect.flatMap(EmailHash, (hash) => hash.hmac(message))

/** The key a patient's quotes are stored under: HMAC of the normalized email. */
export const emailHash = (email: string) => hmac(`email:${normalizeEmail(email)}`)
