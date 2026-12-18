// The card price, paid on the quote's page (src/session.ts) through Stripe's Embedded Checkout. Once the patient has
// consented, the page asks `POST /q/<id>/checkout` for a session's client secret: one line per test, each its share of
// the card price (the lines sum to it exactly), so the receipt itemises the tests for an HSA or FSA claim; cards only
// (HSA and FSA cards are cards). Stripe's webhook (`POST /webhooks/stripe`, `checkout.session.completed`) and the page
// on return (`/q/<id>?session_id=…`) both settle it into the order (src/ordering.ts `settle`): whichever payment
// settles first is the order's, and a card payment that comes second is refunded.
import { Cause, Clock, Config, Effect, Option, Redacted, Schema } from "effect"
import { refusal } from "./catalog.ts"
import { bodyText } from "./errors.ts"
import { Junction } from "./junction.ts"
import { findOrder } from "./orderStore.ts"
import { checkPayable, settle } from "./ordering.ts"
import { pageUrl, type Quote, quoteById } from "./quotes.ts"
import { Event, paidIntent, shares, Stripe, StripeError, verifySignature } from "./stripe.ts"

/** Stripe keeps a session open for at least 30 minutes. */
const MIN_SESSION_S = 31 * 60

/** Each test's share of the card price, weighted by Junction's lab charge for it (equal shares if Junction can't say). */
const lineItems = Effect.fn("checkout.lineItems")(function* (quote: Quote) {
  const codes = quote.markers.map((m) => m[quote.lab])

  const breakdown: Readonly<Record<string, { readonly base_amount_minor?: number | undefined }>> =
    yield* (yield* Junction)
      .estimatePricing(
        codes.flatMap((c) => c?.code ?? []),
        quote.priced_state
      )
      .pipe(
        Effect.map(
          (estimate) => estimate.data[0]?.components.find((c) => c.id === "lab_charge")?.marker_breakdown ?? {}
        ),
        Effect.orElseSucceed(() => ({}))
      )

  const weights = codes.map((c) => (c ? (breakdown[String(c.id)]?.base_amount_minor ?? 0) : 0))
  const amounts = shares(quote.card_cents, weights.some((w) => w === 0) ? [] : weights)

  return quote.markers.map((m, i) => ({ name: m.name, cents: amounts[i] ?? 0 }))
})

/**
 * `POST /q/<id>/checkout`: the client secret of a session for the quote's card price, or a refusal for the page to show.
 * The session ends with the quote (24 hours from its last price, so within Stripe's 24 hours), but no sooner than
 * Stripe allows. Its idempotency key is the quote's version, so a repeated request is the same request to Stripe, and a
 * changed quote (tests, lab, price) gets a new session.
 */
export const checkoutSession = Effect.fn("checkout.checkoutSession")(function* (quote: Quote) {
  if (yield* findOrder(quote.id)) return yield* refusal("quote_ordered", "This order is already paid.")
  yield* checkPayable(quote)
  const lines = yield* lineItems(quote)
  const nowS = Math.floor((yield* Clock.currentTimeMillis) / 1000)
  const expires = Math.max(Math.floor(Date.parse(quote.expires_at) / 1000), nowS + MIN_SESSION_S)
  const version = `${quote.id}:${quote.updated_at}:${quote.card_cents}`

  const session = yield* (yield* Stripe).createSession(
    {
      ui_mode: "embedded_page",
      mode: "payment",
      client_reference_id: quote.id,
      customer_email: quote.email,
      metadata: { quote_id: quote.id },
      payment_intent_data: {
        description: `bloodwork.sh blood test, quote ${quote.id}`,
        metadata: { quote_id: quote.id }
      },
      line_items: lines.map((line) => ({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: line.cents,
          product_data: {
            name: line.name,
            description: "Lab test, including the physician's order and the blood draw"
          }
        }
      })),
      payment_method_types: ["card"],
      expires_at: expires,
      return_url: `${yield* pageUrl(quote.id)}?session_id={CHECKOUT_SESSION_ID}`
    },
    `checkout:${version}`
  )

  if (!session.client_secret) {
    return yield* new StripeError({ status: 502, message: `Stripe's session ${session.id} has no client secret` })
  }

  return session.client_secret
})

/** A Checkout Session, settled into its quote's order once it's paid (the webhook's and the return's way in). */
export const settleSession = Effect.fn("checkout.settleSession")(function* (sessionId: string) {
  const session = yield* (yield* Stripe).getSession(sessionId)
  const intent = paidIntent(session)

  if (!session.client_reference_id || !intent) return "unpaid"
  const quote = yield* quoteById(session.client_reference_id)

  const order = yield* settle(quote, {
    rail: "card",
    id: intent,
    amount_cents: session.amount_total ?? quote.card_cents,
    payer: session.customer_details?.email ?? quote.email
  })

  return order.payment_id === intent ? "applied" : "refunded"
})

/** A JSON answer to Stripe's delivery. */
const outcome = (value: string, status = 200) => Response.json({ outcome: value }, { status })

/** The paid session settled, or a 500 (logged) so that Stripe retries the delivery. */
const settled = (sessionId: string) =>
  settleSession(sessionId).pipe(
    Effect.map((result) => outcome(result)),
    Effect.catchCause((cause) =>
      Effect.as(Effect.logError("Stripe webhook failed; Stripe will retry", Cause.squash(cause)), outcome("error", 500))
    )
  )

/** `POST /webhooks/stripe`, signed with STRIPE_WEBHOOK_SECRET: 400 unsigned, 200 handled, 500 so Stripe retries. */
export const stripeWebhook = Effect.fn("checkout.stripeWebhook")(function* (request: Request) {
  const payload = yield* bodyText(request)
  const secret = yield* Config.Redacted("STRIPE_WEBHOOK_SECRET")

  if (!(yield* verifySignature(Redacted.value(secret), request.headers.get("stripe-signature") ?? "", payload))) {
    return outcome("unauthorized", 400)
  }

  const event = Schema.decodeOption(Schema.fromJsonString(Event))(payload)

  if (Option.isNone(event)) return outcome("bad_request", 400)

  const { type, data } = event.value

  if (type !== "checkout.session.completed") return outcome("ignored")

  return yield* settled(data.object.id)
})
