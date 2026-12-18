// Agent payments: a wallet pays the quote's wallet price over MPP (a USD stablecoin on Tempo) or x402 (USDC on Base),
// both to `WALLET` (packages/payments; x402 only with a Coinbase CDP key, whose facilitator settles it), and a card
// pays the card price over MPP by Stripe shared payment token (method `stripe`, where `STRIPE_PROFILE_ID` is set),
// charged as a PaymentIntent on our Stripe account and kept as a card payment like Checkout's. effect-monetization
// takes the payment before the order is placed: on MCP its `paywall` runs before `order`'s handler (src/mcp.ts) and
// answers an unpaid call with JSON-RPC -32042, whose data offers both rails; over HTTP (`POST /v1/orders`,
// src/ordering.ts) its `pay` answers 402 with both rails' challenge headers. Credentials come back in
// `_meta["org.paymentauth/credential"]` or `_meta["x402/payment"]` (MCP), `Authorization: Payment …` or
// `PAYMENT-SIGNATURE` (HTTP); receipts go out in the result's `_meta` or the response's headers.
import { MCP_URL } from "bloodwork-site/src/content.ts"
import { type Config, Effect, Layer } from "effect"
import type { Amount, Monetization, Price, Receipt } from "effect-monetization"
import { challenge, pay } from "effect-monetization/fetch"
import { type RailsConfig, railsFromConfig } from "payments"
import { Database } from "./database.ts"
import { hmac } from "./emailHash.ts"
import type { Payment } from "./orderStore.ts"
import type { Quote } from "./quotes.ts"

/**
 * The rails, for the MCP server's `paywall` and `POST /v1/orders`, and the `RailsConfig` they opened with; MPP's
 * replay markers go through the `Database` (whose dev client retries a locked local D1). On testnet: bloodwork.sh runs
 * in sandbox mode, where the Stripe key is test mode's too.
 */
export const Payments: Layer.Layer<Monetization | RailsConfig, Config.ConfigError, Database> = Layer.unwrap(
  Effect.map(Database, (sql) => railsFromConfig({ realm: new URL(MCP_URL).host, sql, testnet: true }))
)

/**
 * What a wallet pays for the quote: one cent on testnet whatever the quote says, so the faucets' small balances can pay a
 * whole order (the MCP's instructions say so).
 */
const WALLET_CENTS = 1

/** Dollars, as a price's `amount`. */
// SAFETY: a whole number of cents, to 2 decimals, is a plain decimal.
const dollars = (cents: number) => (cents / 100).toFixed(2) as Amount

/**
 * The quote's net wallet price, and its net card price for a card by SPT (in sandbox mode too: Stripe's test mode
 * charges no real card, and less than 50¢ isn't offered), bound to the quote and good until it expires. The payment carries a keyed reference
 * to the quote, never its id: the id opens the quote, and a payment's fields can end up on chain or with a
 * facilitator. We match a payment to its quote by computing the reference again.
 */
export const priceOf = Effect.fn("payment.priceOf")(function* (quote: Quote) {
  const reference = (yield* hmac(`payment:${quote.id}`)).slice(0, 32)

  const price: Price = {
    amount: dollars(WALLET_CENTS),
    methods: { "stripe/charge": { amount: dollars(quote.card_cents) } },
    description: `bloodwork.sh blood test ${reference}`,
    externalId: reference,
    expires: quote.expires_at,
    meta: { reference }
  }

  return price
})

/**
 * The settled payment as the order keeps it. An MPP payment by Stripe shared payment token (method `stripe`) settles
 * as a PaymentIntent, so the order keeps it as a card payment, refunded through Stripe like a Checkout payment, with
 * the quote's email as its payer like Checkout's.
 */
export const paymentOf = (quote: Quote, receipt: Receipt): Payment =>
  receipt.method === "stripe"
    ? { rail: "card", id: receipt.reference, amount_cents: quote.card_cents, payer: quote.email }
    : {
        rail: receipt.rail === "x402" ? "x402" : "mpp",
        id: receipt.reference,
        amount_cents: WALLET_CENTS,
        payer: receipt.payer
      }

/** The request's payment for the quote over HTTP: the receipt, or the 402 that answers a request that didn't pay. */
export const payOverHttp = (quote: Quote, request: Request) =>
  priceOf(quote).pipe(
    Effect.flatMap((price) => pay(price, request)),
    Effect.map((receipt) => ({ kind: "settled" as const, receipt })),
    Effect.catchTag("PaymentRequired", (error) =>
      Effect.succeed({ kind: "challenge" as const, response: challenge(error) })
    )
  )
