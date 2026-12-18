// Paying for a quote and what follows, on the Worker: the checks before any payment (consent, expiry, the time still
// open), the first settlement winning the order (`settle`, for every rail: MPP and x402 in src/payment.ts, the card in
// src/checkout.ts), the order as get_order shows it, `reschedule`, `cancel_order`, the requisition link, and
// `POST /v1/orders`. The order itself is placed, booked and emailed by the order workflow (src/orderWorkflowLive.ts),
// started here once a payment wins.
import { Cause, Clock, Config, Effect, Option, Schema } from "effect"
import type { JsonObject, Price, Receipt } from "effect-monetization"
import { stamp } from "effect-monetization/fetch"
import { quoteEvent } from "./analytics.ts"
import { Next, openSites, openTimesNear, Refusal, refusal, refusalFor, rejection, SiteAddress } from "./catalog.ts"
import { batch, write } from "./database.ts"
import { sendCancellationEmail, sendMovedEmail, sendPaidEmail } from "./email.ts"
import { announce } from "./events.ts"
import { Junction } from "./junction.ts"
import {
  type Appointment as StoredAppointment,
  claimOrder,
  findOrder,
  type Order,
  type Payment,
  raiseIncident,
  sendBack,
  storedAppointment,
  updateOrder,
  usd,
  walletRefundIncident
} from "./orderStore.ts"
import { Orders } from "./orders.ts"
import { paymentOf, payOverHttp, priceOf } from "./payment.ts"
import {
  appendEvent,
  isExpired,
  pageUrl,
  type Quote,
  QUOTE_ID,
  QUOTE_STATUSES,
  quoteById,
  QuoteView,
  quoteView
} from "./quotes.ts"
import { Stripe } from "./stripe.ts"
import { When, when, zonedAt } from "./time.ts"
import { signRequisition, verifyRequisition } from "./token.ts"
import { Tracking, trackingOf } from "./tracking.ts"

/** Before the draw, an order can still be moved or cancelled. */
const OPEN_STATUSES: ReadonlyArray<Order["status"]> = ["paid", "ordered", "booked"]

/**
 * The calls a quote is waiting on, as facts (at most two, in the order the flow goes): consent, a time, the payment,
 * or results to read. None while nothing is waiting, or once the order runs on its own (MCP events report it).
 */
export const nextFor = (view: {
  readonly quote_id: string
  readonly status: string
  readonly lab: string
  readonly radius_miles: number
  readonly slot: unknown
  readonly patient: { readonly zip: string }
  readonly consent: { readonly results_opt_in: boolean | null }
  readonly order?: {
    readonly appointment: { readonly cancelled: boolean; readonly address: { readonly zip: string } } | null
  } | null
}): Array<Next> => {
  const quote_id = view.quote_id

  switch (view.status) {
    case "awaiting_consent":
      return [
        {
          tool: "handoff",
          args: { quote_id },
          why: "answers the page link for the patient; consent also needs the emailed link"
        },
        { tool: "get_order", args: { quote_id }, why: "shows when consent is given" }
      ]
    case "consented":
      if (!view.slot) {
        return [
          {
            tool: "find_slots",
            args: { zip: view.patient.zip, lab: view.lab, radius_miles: view.radius_miles },
            why: "lists open times at the quote's lab"
          },
          { tool: "quote", args: { quote_id }, why: "sets a time with `slot`" }
        ]
      }

      return [
        { tool: "order", args: { quote_id }, why: "pays by wallet and books the time" },
        {
          tool: "handoff",
          args: { quote_id },
          why: "the patient pays by card on the page; get_order shows the order once they have"
        }
      ]
    case "booked": {
      const appointment = view.order?.appointment

      if (!appointment?.cancelled) return []

      return [
        {
          tool: "find_slots",
          args: { zip: appointment.address.zip, lab: view.lab, radius_miles: view.radius_miles },
          why: "lists open times at the order's lab; the lab cancelled the appointment"
        },
        { tool: "reschedule", args: { quote_id }, why: "books another time with `slot`" }
      ]
    }

    case "resulted":
      return view.consent.results_opt_in ? [{ tool: "get_results", args: { quote_id }, why: "reads the results" }] : []
    default:
      return []
  }
}

/** `view` with its `next`, when it has any. */
export const withNext = <V extends Parameters<typeof nextFor>[0]>(view: V) => {
  const next = nextFor(view)

  return next.length > 0 ? { ...view, next } : view
}

export const ORDER_STATUSES = ["paid", "ordered", "booked", "drawn", "resulted", "cancelled", "failed"] as const

const Appointment = Schema.Struct({
  id: Schema.String,
  external_id: Schema.NullOr(Schema.String).annotate({ description: "The code the patient gives at the front desk." }),
  timezone: Schema.String,
  site_code: Schema.NullOr(Schema.String),
  site_name: Schema.NullOr(Schema.String),
  address: SiteAddress,
  changed: Schema.Boolean,
  cancelled: Schema.Boolean.annotate({
    description: "The lab cancelled this appointment (a center closing, say); the order stands until another is booked."
  }),
  ...When.fields
})

/** What get_order, order, reschedule and cancel_order answer. */
export const OrderView = Schema.Struct({
  ...QuoteView.fields,
  status: Schema.Literals([...QUOTE_STATUSES, ...ORDER_STATUSES]),
  order: Schema.NullOr(
    Schema.Struct({
      status: Schema.Literals(ORDER_STATUSES),
      placed_at: Schema.String,
      payment: Schema.Struct({
        rail: Schema.Literals(["mpp", "x402", "card"]),
        reference: Schema.String,
        amount: Schema.String,
        amount_cents: Schema.Int,
        payer: Schema.NullOr(Schema.String),
        refunded: Schema.Boolean
      }),
      appointment: Schema.NullOr(Appointment),
      requisition_url: Schema.NullOr(Schema.String),
      tracking: Schema.NullOr(Tracking).annotate({
        description: "Where the order is and when its results are expected; null once cancelled or failed."
      })
    })
  ),
  next: Schema.optionalKey(Schema.Array(Next))
})

export type OrderView = typeof OrderView.Type

/** Now, as an ISO timestamp. */
const nowIso = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())

/** Whatever the order is, as get_order shows it. */
export const orderView = Effect.fn("ordering.orderView")(function* (quote: Quote) {
  const order = yield* findOrder(quote.id)
  const base = yield* quoteView(quote)

  if (!order) {
    const unordered: OrderView = withNext({ ...base, order: null })

    return unordered
  }

  const origin = yield* Config.String("ORIGIN")

  const requisitionUrl =
    order.status === "booked" ? `${origin}/requisitions/${quote.id}?t=${yield* signRequisition(quote.id)}` : null

  const tracking = yield* trackingOf(quote, order)

  const view: OrderView = withNext({
    ...base,
    status: order.status,
    order: {
      status: order.status,
      placed_at: order.created_at,
      payment: {
        rail: order.payment_rail,
        reference: order.payment_id,
        amount: usd(order.amount_cents),
        amount_cents: order.amount_cents,
        payer: order.payer,
        refunded: order.refunded_at !== null
      },
      appointment: order.appointment && {
        id: order.appointment.id,
        external_id: order.appointment.external_id,
        timezone: order.appointment.timezone,
        site_code: order.appointment.site_code,
        site_name: order.appointment.site_name,
        address: order.appointment.address,
        changed: order.appointment.changed,
        cancelled: order.appointment.cancelled_at !== undefined,
        ...when(zonedAt(order.appointment.start, order.appointment.timezone))
      },
      requisition_url: requisitionUrl,
      tracking
    }
  })

  return view
})

/** The quote's time is still open, or a refusal offering the nearest open times (that center's first). */
const checkSlot = Effect.fn("ordering.checkSlot")(function* (quote: Quote) {
  const slot = quote.slot
  const view = yield* quoteView(quote)

  if (!slot) {
    const open = openTimesNear(
      yield* openSites(quote.lab, quote.zip, quote.radius_miles),
      yield* Clock.currentTimeMillis
    )

    return yield* refusal("no_slot", "The quote has no time yet. Nothing was charged.", {
      guidance: "details.open_times has the lab's soonest open times; quote with quote_id and one as slot sets it.",
      details: { open_times: open },
      next: nextFor({ ...view, slot: null })
    })
  }

  const sites = yield* openSites(slot.lab, quote.zip, quote.radius_miles)
  const site = sites.find((s) => s.site_code === slot.site_code)

  if (site?.times.some((t) => t.start === slot.start)) return
  const open = openTimesNear(sites, Date.parse(slot.start), site)
  const nearest = open[0]

  return yield* refusal(
    "slot_unavailable",
    `The quote's time, ${view.slot?.local} at ${slot.site_name}, isn't open any more. Nothing was charged.`,
    {
      guidance: open.length
        ? "details.open_times has the nearest open times; quote with quote_id and one of them as slot sets it, then order goes through."
        : "The lab has no open times nearby; quote with a wider radius_miles searches further.",
      details: { open_times: open },
      next: nearest
        ? [
            {
              tool: "quote",
              args: {
                quote_id: quote.id,
                slot: { lab: nearest.lab, site_code: nearest.site_code, booking_key: nearest.booking_key }
              },
              why: "sets the nearest open time"
            }
          ]
        : []
    }
  )
})

/** What has to hold before anyone pays: consent, an unexpired quote, a time still open. */
export const checkPayable = Effect.fn("ordering.checkPayable")(function* (quote: Quote) {
  if (isExpired(quote)) {
    return yield* refusal("quote_expired", `This quote expired at ${quote.expires_at}. Nothing was charged.`, {
      guidance: "quote with the same patient and tests makes a new one.",
      details: { expires_at: quote.expires_at }
    })
  }

  if (!quote.consented_at) {
    return yield* refusal("consent_missing", "The patient hasn't given consent yet. Nothing was charged.", {
      guidance: "Consent comes from the link emailed to the patient; get_order shows when it's given.",
      details: { page_url: yield* pageUrl(quote.id) },
      next: nextFor(yield* quoteView(quote))
    })
  }

  yield* checkSlot(quote)
})

/**
 * Starts the order's run; it's idempotent, so a repeat (a retried call, a second settlement) is harmless. A run that
 * didn't start is logged: the next order or get_order starts it.
 */
const startRun = (quoteId: string) =>
  Effect.flatMap(Orders, (orders) => orders.start(quoteId)).pipe(
    Effect.asVoid,
    Effect.catchTag("OrdersPoolError", (error) =>
      Effect.logError(`quote ${quoteId}: the order workflow didn't start; the next order or get_order retries`, error)
    )
  )

/**
 * A settled payment for the quote: the first claims the order and starts its workflow. One that comes later is sent
 * back: a card refunded at once, a wallet payment raised for staff to return by hand.
 */
export const settle = Effect.fn("ordering.settle")(function* (quote: Quote, payment: Payment) {
  const { order, won, created } = yield* claimOrder(quote.id, payment)

  if (won) {
    yield* quoteEvent(quote.id, "paid", { rail: payment.rail })

    if (created && quote.contact_deleted_at === null) {
      yield* sendPaidEmail(quote, payment.amount_cents, payment.rail === "card").pipe(
        Effect.catch((error) =>
          raiseIncident("email_failed", quote.id, `The payment email wasn't sent: ${error.message}`)
        )
      )
    }

    yield* startRun(quote.id)

    return order
  }

  if (payment.rail === "card") {
    yield* (yield* Stripe)
      .refund(payment.id, `refund:${payment.id}`)
      .pipe(
        Effect.catch((error) =>
          walletRefundIncident(
            "duplicate_payment",
            quote.id,
            payment,
            `Stripe didn't refund a second card payment: ${error.message}.`
          )
        )
      )
  } else {
    yield* walletRefundIncident(
      "duplicate_payment",
      quote.id,
      payment,
      `The quote was already paid (${order.payment_rail} ${order.payment_id}).`
    )
  }

  return order
})

/** An order that exists answers as it is; a paid one whose run didn't start gets it started. */
const existing = Effect.fn("ordering.existing")(function* (quote: Quote) {
  const order = yield* findOrder(quote.id)

  if (order?.status === "paid") yield* startRun(quote.id)

  return order
})

export type OrderAttempt =
  | { readonly kind: "refused"; readonly refusal: Refusal }
  | { readonly kind: "ordered"; readonly view: OrderView; readonly meta?: JsonObject }

/** Everything `order` checks before a payment; fails with the refusal. Whether the quote is already ordered. */
const beforePayment = Effect.fn("ordering.beforePayment")(function* (quote: Quote) {
  if (yield* existing(quote)) return true

  yield* checkPayable(quote)

  return false
})

/**
 * What `order` charges for the quote, before its handler runs (src/mcp.ts `OrderPaywall`): its price when it's
 * payable, else nothing, and the handler answers why (the order already placed, or the refusal).
 */
export const orderPrice = Effect.fn("ordering.orderPrice")(
  function* (quoteId: string) {
    const quote = yield* quoteById(quoteId)

    return (yield* beforePayment(quote)) ? Option.none<Price>() : Option.some(yield* priceOf(quote))
  },
  Effect.catchCause(() => Effect.succeedNone)
)

/**
 * `order` over MCP, after `orderPrice`: the order (paid now or before), or a refusal. `paid` is this call's payment.
 * Unpaid, the quote may be payable now though it wasn't when the price was worked out a moment ago (a lab call failed
 * then, say): nothing is charged, and ordering again pays for it.
 */
export const orderOverMcp = Effect.fn("ordering.orderOverMcp")(
  function* (quoteId: string, paid: Option.Option<Receipt>) {
    const quote = yield* quoteById(quoteId)

    if (Option.isNone(paid)) {
      if (yield* beforePayment(quote)) {
        const ordered: OrderAttempt = { kind: "ordered", view: yield* orderView(quote) }

        return ordered
      }

      return yield* refusal("upstream_unavailable", "The quote couldn't be checked just now. Nothing was charged.", {
        guidance: "order again pays for it."
      })
    }

    yield* settle(quote, paymentOf(quote, paid.value))
    const ordered: OrderAttempt = { kind: "ordered", view: yield* orderView(quote), meta: paid.value.meta }

    return ordered
  },
  (effect, quoteId) =>
    Effect.catchCause(effect, (cause) =>
      Effect.map(refusalFor(`order of ${quoteId}`, true)(Cause.squash(cause)), (refused): OrderAttempt => ({
        kind: "refused",
        refusal: refused
      }))
    )
)

const JSON_HEADERS = { "cache-control": "no-store" }

/** An HTTP order's answer when it can't go on: a refusal is a 409, anything else a logged 500. */
const orderFailed = Effect.fn("ordering.orderFailed")(function* (quoteId: string, cause: unknown) {
  if (cause instanceof Refusal) return Response.json({ error: cause.message }, { status: 409, headers: JSON_HEADERS })
  yield* Effect.logError(`order of ${quoteId} over HTTP failed`, cause)

  return Response.json(
    { error: "Something went wrong on our side; try again shortly." },
    { status: 500, headers: JSON_HEADERS }
  )
})

/** An HTTP order's JSON body, as far as the order reads it. */
const OrderBody = Schema.Struct({ quote_id: Schema.String })

/** The quote to pay for, or the order it already is. */
const payableQuote = Effect.fn("ordering.payableQuote")(function* (quoteId: string) {
  const quote = yield* quoteById(quoteId)

  if (yield* existing(quote)) return Response.json(yield* orderView(quote), { headers: JSON_HEADERS })

  yield* checkPayable(quote)

  return quote
})

/** Before an HTTP order pays: the quote to pay for, or the answer (a bad request, the order it already is, a refusal). */
const quoteToPay = Effect.fn("ordering.quoteToPay")(function* (request: Request) {
  const quoteId = yield* Effect.tryPromise(() => request.clone().json()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(OrderBody)),
    Effect.map((body) => body.quote_id),
    Effect.orElseSucceed(() => "")
  )

  if (!QUOTE_ID.test(quoteId))
    return Response.json({ error: 'Send JSON { "quote_id": "q_…" }.' }, { status: 400, headers: JSON_HEADERS })

  return yield* payableQuote(quoteId).pipe(Effect.catchCause((cause) => orderFailed(quoteId, Cause.squash(cause))))
})

/** After an HTTP order paid: the order placed, as JSON with its receipt header. */
const settledOverHttp = Effect.fn("ordering.settledOverHttp")(
  function* (quote: Quote, receipt: Receipt) {
    yield* settle(quote, paymentOf(quote, receipt))

    return stamp(Response.json(yield* orderView(quote), { headers: JSON_HEADERS }), receipt)
  },
  (effect, quote) => Effect.catchCause(effect, (cause) => orderFailed(quote.id, Cause.squash(cause)))
)

/**
 * `POST /v1/orders` with `{ "quote_id": … }`: the same order over HTTP 402. Without a credential, 402 with both rails'
 * challenges; with one, the order as JSON with its receipt header. A refusal is a 409.
 */
export const orderOverHttp = Effect.fn("ordering.orderOverHttp")(
  function* (request: Request) {
    const quote = yield* quoteToPay(request)

    if (quote instanceof Response) return quote
    const paid = yield* payOverHttp(quote, request)

    if (paid.kind === "challenge") return paid.response

    return yield* settledOverHttp(quote, paid.receipt)
  },
  Effect.catchCause((cause) => orderFailed("", Cause.squash(cause)))
)

/** The quote's order, while it can still be moved or cancelled; else the refusal saying why not. */
const openOrder = Effect.fn("ordering.openOrder")(function* (quoteId: string) {
  const [quote, order] = yield* Effect.all([quoteById(quoteId), findOrder(quoteId)], { concurrency: "unbounded" })

  if (!order) {
    return yield* refusal("not_ordered", "This quote hasn't been ordered.", {
      guidance: "order pays for it and books its time; get_order shows where it stands.",
      details: { status: (yield* quoteView(quote)).status }
    })
  }

  if (!OPEN_STATUSES.includes(order.status)) {
    return yield* refusal("order_locked", `The order is ${order.status}, so it can't change.`, {
      guidance: "An order can be moved or cancelled until the sample is drawn.",
      details: { status: order.status }
    })
  }

  return { quote, order }
})

/**
 * `reschedule`: moves the booked appointment to another open time at the same lab, or books one when the lab cancelled
 * it, and emails the patient the new time with the updated calendar invite.
 */
export const reschedule = Effect.fn("ordering.reschedule")(function* (
  quoteId: string,
  slot: { readonly site_code: string; readonly booking_key: string }
) {
  const { quote, order } = yield* openOrder(quoteId)

  if (order.status !== "booked" || !order.appointment || !order.junction_order_id) {
    return yield* refusal("not_booked", "The appointment isn't booked yet.", {
      guidance: "get_order shows when it is; the appointment.booked event says so too.",
      details: { status: order.status }
    })
  }

  const orderId = order.junction_order_id
  const rebook = order.appointment.cancelled_at !== undefined
  const junction = yield* Junction

  const moved = yield* (
    rebook
      ? junction.bookAppointment(orderId, slot.booking_key)
      : junction.rescheduleAppointment(orderId, slot.booking_key)
  ).pipe(
    Effect.mapError(
      rejection(rebook ? "Junction couldn't book the appointment" : "Junction couldn't move the appointment")
    )
  )

  const appointment = rebook
    ? storedAppointment(moved, slot.site_code, false)
    : {
        ...storedAppointment(moved, slot.site_code, false),
        id: order.appointment.id,
        external_id: moved.external_id ?? order.appointment.external_id
      }

  yield* batch([
    updateOrder(quoteId, { appointment }),
    appendEvent(quoteId, { type: rebook ? "appointment.booked" : "appointment.changed", data: { appointment } })
  ])
  yield* announce(quoteId)
  yield* sendMovedEmail(quote, appointment, "agent").pipe(
    Effect.catch((error) =>
      raiseIncident("email_failed", quoteId, `The moved-appointment email wasn't sent: ${error.message}`)
    )
  )

  return yield* orderView(quote)
})

/**
 * Cancels the order's appointment at Junction, with its reason. It's marked cancelled on the order first, so Junction's
 * appointment webhook doesn't take this for the lab cancelling it; if Junction refuses, the mark is undone, unless
 * Junction has it cancelled already (as it does for an order the lab cancelled), which leaves nothing to undo.
 */
const cancelAppointment = Effect.fn("ordering.cancelAppointment")(function* (
  quoteId: string,
  orderId: string,
  appointment: StoredAppointment
) {
  const junction = yield* Junction
  const reasons = yield* junction.cancellationReasons
  const reason = reasons.find((r) => /other/i.test(r.name)) ?? reasons[0]

  if (!reason) return yield* Effect.die(new Error("Junction offers no cancellation reason"))
  yield* write(updateOrder(quoteId, { appointment: { ...appointment, cancelled_at: yield* nowIso } }))

  const alreadyCancelled = junction.getAppointment(orderId).pipe(
    Effect.map((current) => current.event_status === "cancelled"),
    Effect.orElseSucceed(() => false)
  )

  yield* junction.cancelAppointment(orderId, reason.id, "Cancelled by the patient's agent").pipe(
    Effect.asVoid,
    Effect.catch((error) =>
      Effect.gen(function* () {
        if (yield* alreadyCancelled) return
        yield* write(updateOrder(quoteId, { appointment }))

        return yield* rejection("Junction couldn't cancel the appointment")(error)
      })
    )
  )
})

/**
 * `cancel_order`, before the draw: cancels the appointment (with its reason) and the order at Junction, refunds a card
 * or raises a wallet payment for staff to send back, stops the workflow and emails the patient. An order the lab or
 * Junction cancelled itself has nothing left to cancel there (Junction refuses to cancel its appointment). The order's
 * cancel at Junction is marked first, so Junction's order webhook doesn't take it for the lab cancelling it; and the
 * order is marked cancelled before the refund, so the run's compensations (once it's interrupted) find nothing left
 * to refund.
 */
export const cancelOrder = Effect.fn("ordering.cancelOrder")(function* (quoteId: string) {
  const { quote, order } = yield* openOrder(quoteId)
  const orderId = order.junction_order_id
  const appointment = order.appointment
  const labCancelled = appointment?.cancelled_at !== undefined
  const junction = yield* Junction
  const endedAtJunction = orderId ? /\.cancelled$/.test((yield* junction.getOrder(orderId)).last_event.status) : false

  if (orderId && appointment && !labCancelled && !endedAtJunction) {
    yield* cancelAppointment(quoteId, orderId, appointment)
  }

  if (orderId && !endedAtJunction) {
    yield* write(updateOrder(quoteId, { junction_cancel_requested_at: yield* nowIso }))
    yield* junction.cancelOrder(orderId).pipe(Effect.mapError(rejection("Junction couldn't cancel the order")))
  }

  yield* write(updateOrder(quoteId, { status: "cancelled" }))
  const refundId = yield* sendBack(order, "The order was cancelled.")

  yield* batch([
    ...(refundId ? [updateOrder(quoteId, { refund_id: refundId })] : []),
    appendEvent(quoteId, {
      type: "order.cancelled",
      data: { refund: refundId ? `card refund ${refundId}` : "wallet refund by hand" }
    })
  ])
  yield* announce(quoteId)
  yield* Effect.flatMap(Orders, (orders) => orders.interrupt(quoteId)).pipe(
    Effect.catchTag("OrdersPoolError", (error) =>
      Effect.logError(`quote ${quoteId}: the order workflow wasn't interrupted`, error)
    )
  )

  const cancelled = (yield* findOrder(quoteId))!
  yield* sendCancellationEmail(quote, cancelled, !labCancelled).pipe(
    Effect.catch((error) => Effect.logError(`quote ${quoteId}: the cancellation email wasn't sent`, error))
  )

  return yield* orderView(quote)
})

/** `GET /requisitions/<quoteId>?t=…`: the requisition PDF from Junction, behind get_order's signed link. */
export const requisition = Effect.fn("ordering.requisition")(function* (quoteId: string, token: string | null) {
  if (!(yield* verifyRequisition(quoteId, token)))
    return new Response("This link has expired. Ask for a new one.", { status: 403 })
  const orderId = (yield* findOrder(quoteId))?.junction_order_id

  if (!orderId) return new Response("Not found", { status: 404 })
  const pdf = yield* (yield* Junction).requisitionPdf(orderId)

  return new Response(pdf, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="requisition-${quoteId}.pdf"`,
      "cache-control": "private, no-store"
    }
  })
})
