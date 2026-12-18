// What the order workflow's activities do (orderWorkflowLive.ts), on the pool's Worker: it imports this module only
// at run time, because the stack imports the workflow's module and this one needs `cloudflare:workers`. `make` gives
// the steps with their services: the pool's own D1 binding (bindings.ts binds the same database and email sender),
// Junction and Stripe with the workflow's keys (`Settings`). Activities run at least once, so each step is safe to
// repeat: Junction's idempotency key on the order, the existing appointment read before booking, Stripe's idempotency
// key on refunds, `results.ready` appended once. Each event a step appends is delivered to the quote's webhook
// subscriptions (src/events.ts) before the step ends.
import { env } from "cloudflare:workers"
import { Cause, Clock, Effect, Layer } from "effect"
import { WorkerEnvironment } from "effect-cf"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { LAB_NAMES, nearestTimes, sitesOf } from "./catalog.ts"
import { batch, Database, write } from "./database.ts"
import { type Email, EmailLayer, sendOrderFailedEmail, sendRequisitionEmail, sendResultsEmail } from "./email.ts"
import { deliverEvents } from "./events.ts"
import { Junction, JunctionConfig, type JunctionError, orAbsent } from "./junction.ts"
import { DevMode } from "./mode.ts"
import {
  findOrder,
  orderPayment,
  type OrderStatus,
  raiseIncident,
  sendBack,
  storedAppointment,
  updateOrder
} from "./orderStore.ts"
import { RetryableStepError, StepFailure } from "./orderWorkflow.ts"
import type { Settings, Steps } from "./orderWorkflowLive.ts"
import { appendEvent, findQuote, hasEvent, type Quote } from "./quotes.ts"
import { Stripe, StripeConfig } from "./stripe.ts"

/** Now, as an ISO timestamp. */
const nowIso = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())

const quoteOf = Effect.fn("orderSteps.quoteOf")(function* (quoteId: string) {
  const quote = yield* findQuote(quoteId)

  if (!quote) return yield* new StepFailure({ message: `quote ${quoteId} doesn't exist` })

  return quote
})

const orderOf = Effect.fn("orderSteps.orderOf")(function* (quoteId: string) {
  const order = yield* findOrder(quoteId)

  if (!order) return yield* new StepFailure({ message: `quote ${quoteId} has no paid order` })

  if (order.status === "cancelled") return yield* new StepFailure({ message: `the order for ${quoteId} was cancelled` })

  return order
})

/** The order's payment, which the workflow's compensation refunds. */
const paymentOf = Effect.fn("orderSteps.paymentOf")(function* (quoteId: string) {
  return orderPayment(yield* orderOf(quoteId))
})

/**
 * The compensation for the payment, when the order couldn't be placed or booked: a card payment is refunded, a wallet
 * payment raises an incident to send it back by hand, the order is marked failed and the patient emailed (once, when it
 * first fails). A cancelled order was already refunded by cancel_order.
 */
const refundPayment = Effect.fn("orderSteps.refundPayment")(function* (quoteId: string, why: string) {
  const order = yield* findOrder(quoteId)

  if (!order || order.status === "cancelled") return

  yield* raiseIncident("order_failed", quoteId, `The order couldn't be placed: ${why}`)
  const refundId = yield* sendBack(order, "The order couldn't be placed.")
  yield* write(updateOrder(quoteId, { status: "failed", ...(refundId ? { refund_id: refundId } : {}) }))
  const quote = yield* findQuote(quoteId)

  if (!quote || order.status === "failed" || quote.contact_deleted_at !== null) return

  yield* sendOrderFailedEmail(quote, order).pipe(
    Effect.catch((error) =>
      raiseIncident("email_failed", quoteId, `The order-failed email wasn't sent: ${error.message}`)
    )
  )
})

/** Marks the order's cancel as ours, then asks Junction to cancel it; a refusal is only logged. */
const requestCancel = Effect.fn("orderSteps.requestCancel")(function* (quoteId: string, orderId: string) {
  yield* write(updateOrder(quoteId, { junction_cancel_requested_at: yield* nowIso }))
  yield* (yield* Junction)
    .cancelOrder(orderId)
    .pipe(Effect.catch((error) => Effect.logError(`Junction order ${orderId} wasn't cancelled`, error)))
})

/**
 * The quote's lab order at Junction: its user (the quote id is our id for it), then the walk-in order. cancel_order may
 * have run while the order was being placed, when it couldn't cancel what didn't exist yet: then it's cancelled here.
 */
const createJunctionOrder = Effect.fn("orderSteps.createJunctionOrder")(function* (quoteId: string) {
  const quote = yield* quoteOf(quoteId)
  yield* orderOf(quoteId)

  if (!quote.address || !quote.consents) {
    return yield* new StepFailure({ message: `quote ${quoteId} has no address or consent` })
  }

  const consents = quote.consents
  const address = quote.address
  const junction = yield* Junction
  const userId = yield* junction.createUser(quoteId)

  const order = yield* junction.createOrder({
    userId,
    providerIds: quote.markers.flatMap((m) => m[quote.lab]?.code ?? []),
    patient: {
      firstName: quote.first_name,
      lastName: quote.last_name,
      dob: quote.dob,
      gender: quote.sex,
      phone: quote.phone,
      email: quote.email
    },
    address: {
      firstLine: address.line1,
      ...(address.line2 ? { secondLine: address.line2 } : {}),
      city: address.city,
      state: address.state,
      zip: address.zip
    },
    consents: {
      "hipaa-authorization": consents["hipaa-authorization"] ?? quote.consented_at!,
      "terms-of-use": consents["terms-of-use"] ?? quote.consented_at!,
      "telehealth-informed-consent": consents["telehealth-informed-consent"] ?? quote.consented_at!
    },
    idempotencyKey: `order:${quoteId}`
  })

  yield* batch([
    updateOrder(quoteId, {
      status: "ordered",
      junction_user_id: userId,
      junction_order_id: order.id,
      ...(order.order_transaction ? { junction_order_transaction_id: order.order_transaction.id } : {})
    }),
    appendEvent(quoteId, { type: "order.placed", data: { junction_order_id: order.id } })
  ])
  yield* deliverEvents(quoteId)

  if ((yield* findOrder(quoteId))?.status === "cancelled") yield* requestCancel(quoteId, order.id)

  return { userId, orderId: order.id }
})

/**
 * The compensation for the Junction order: cancel it (and so stop it being drawn) when the workflow fails later. An
 * order cancel_order cancelled is already settled at Junction (cancel_order interrupts the run after it).
 */
const cancelJunctionOrder = Effect.fn("orderSteps.cancelJunctionOrder")(function* (quoteId: string, orderId: string) {
  if ((yield* findOrder(quoteId))?.status === "cancelled") return
  yield* requestCancel(quoteId, orderId)
})

/**
 * When the quote's own booking key didn't book (`error`): the same start at that center if it's still open, else that
 * center's closest open time, else the closest open time at any nearby center.
 */
const bookClosest = Effect.fn("orderSteps.bookClosest")(function* (
  quote: Quote,
  slot: NonNullable<Quote["slot"]>,
  orderId: string,
  error: JunctionError
) {
  yield* Effect.log(`quote ${quote.id}: its time didn't book (${error.message}); finding the closest open one`)
  const junction = yield* Junction

  const sites = sitesOf(slot.lab, yield* junction.pscAvailability(slot.lab, quote.zip, quote.radius_miles))
  const want = Date.parse(slot.start)
  const atSite = sites.filter((s) => s.site_code === slot.site_code)

  const same = atSite.flatMap((s) =>
    s.times.filter((t) => t.start === slot.start).map((time) => ({ site: s, time }))
  )[0]

  const pick = same ?? nearestTimes(atSite, want)[0] ?? nearestTimes(sites, want)[0]

  if (!pick) {
    return yield* new StepFailure({ message: `${LAB_NAMES[slot.lab]} has no open times near ${quote.zip}` })
  }

  const appointment = yield* junction.bookAppointment(orderId, pick.time.booking_key)

  return storedAppointment(
    appointment,
    pick.site.site_code,
    pick.time.start !== slot.start || pick.site.site_code !== slot.site_code
  )
})

/**
 * Books the quote's time. Junction holds nothing between quote and order, so a stale booking key books the closest
 * open time instead (`bookClosest`). An appointment the order already has (a repeated run) is kept.
 */
const bookSlot = Effect.fn("orderSteps.bookSlot")(function* (quoteId: string, orderId: string) {
  const quote = yield* quoteOf(quoteId)
  yield* orderOf(quoteId)
  const slot = quote.slot

  if (!slot) return yield* new StepFailure({ message: `quote ${quoteId} has no time` })

  const junction = yield* Junction
  const existing = yield* orAbsent(junction.getAppointment(orderId))

  const booked =
    existing && existing.event_status !== "cancelled"
      ? storedAppointment(existing, slot.site_code, false)
      : yield* junction.bookAppointment(orderId, slot.booking_key).pipe(
          Effect.map((appointment) => storedAppointment(appointment, slot.site_code, false)),
          Effect.catch((error) => bookClosest(quote, slot, orderId, error))
        )

  yield* batch([
    updateOrder(quoteId, { status: "booked", appointment: booked }),
    appendEvent(quoteId, { type: "appointment.booked", data: { appointment: booked } })
  ])
  yield* deliverEvents(quoteId)

  return booked
})

/**
 * Emails the patient the time, the center, their code and the requisition PDF. The order stands without the email, so
 * a failure here is an incident for staff, not a failed order.
 */
const emailRequisition = Effect.fn("orderSteps.emailRequisition")(function* (
  quoteId: string,
  orderId: string,
  origin: string
) {
  const [quote, order] = yield* Effect.all([quoteOf(quoteId), orderOf(quoteId)], { concurrency: "unbounded" })

  if (!order.appointment) return yield* new StepFailure({ message: `the order for ${quoteId} isn't booked` })
  const appointment = order.appointment

  return yield* (yield* Junction).requisitionPdf(orderId).pipe(
    Effect.flatMap((pdf) => sendRequisitionEmail(quote, appointment, pdf, `${origin}/q/${quoteId}`)),
    Effect.as("sent"),
    Effect.catch((error) =>
      Effect.as(raiseIncident("email_failed", quoteId, `The requisition email wasn't sent: ${error.message}`), "failed")
    )
  )
})

/**
 * Sandbox only: moves the order one step along as Junction's lab would, through the quote page's own "simulate lab
 * progress" (src/session.ts), so the webhook handler does all a real delivery does. An order no longer at one of
 * `from` (moved on by hand) is left alone, and a failure is only logged: it never fails the run.
 */
const advanceSandbox = Effect.fn("orderSteps.advanceSandbox")(
  function* (quoteId: string, from: ReadonlyArray<OrderStatus>, origin: string) {
    const status = (yield* findOrder(quoteId))?.status

    if (!status || !from.includes(status)) return `skipped (${status ?? "no order"})`

    const response = yield* (yield* HttpClient.HttpClient).execute(
      HttpClientRequest.post(`${origin}/q/${quoteId}/simulate`).pipe(HttpClientRequest.bodyFormData(new FormData()))
    )

    if (response.status >= 200 && response.status < 300) return "advanced"

    return `refused: ${response.status} ${yield* response.text}`
  },
  (effect, quoteId) =>
    Effect.catchCause(effect, (cause) =>
      Effect.as(Effect.logError(`quote ${quoteId}: the sandbox order wasn't moved on`, Cause.squash(cause)), "failed")
    )
)

/**
 * Emails the patient that results are ready, with their signed link to the lab's report, and appends `results.ready`
 * (once, since the activity can run again). A failed email is an incident for staff.
 */
const emailResults = Effect.fn("orderSteps.emailResults")(function* (
  quoteId: string,
  results: { readonly at: string; readonly link: string; readonly share?: string }
) {
  const quote = yield* quoteOf(quoteId)

  const sent = yield* sendResultsEmail(quote, results.link, results.share).pipe(
    Effect.as("sent"),
    Effect.catch((error) =>
      Effect.as(
        raiseIncident("results_email_failed", quoteId, `The results email wasn't sent: ${error.message}`),
        "failed"
      )
    )
  )

  if (!(yield* hasEvent(quoteId, "results.ready"))) {
    yield* write(
      appendEvent(quoteId, { type: "results.ready", data: { report_status: "final", reported_at: results.at } })
    )
    yield* deliverEvents(quoteId)
  }

  return sent
})

/**
 * The steps' services on the pool: its `DB` and `EMAIL` bindings (bindings.ts `bindOrderPool`; dev-mode when `alchemy dev`
 * set the pool's `ALCHEMY_DEV`), and Junction and Stripe with the workflow's keys. Built for each step, so a step whose services
 * can't be built fails like any passing failure, and is retried.
 */
const services = (settings: Settings) =>
  Layer.mergeAll(
    Layer.mergeAll(Database.layer.pipe(Layer.provide(DevMode.poolLayer)), EmailLayer).pipe(
      Layer.provide(Layer.succeed(WorkerEnvironment)(env))
    ),
    Junction.layer.pipe(Layer.provide(Layer.succeed(JunctionConfig)({ apiKey: settings.junctionKey }))),
    Stripe.layer.pipe(Layer.provide(Layer.succeed(StripeConfig)({ secretKey: settings.stripeKey })))
  ).pipe(Layer.provideMerge(FetchHttpClient.layer))

/** A step's failure as the workflow sees it: a `StepFailure` stays one, anything else is retryable. */
const retryable = (error: { readonly message: string }) =>
  error instanceof StepFailure ? error : new RetryableStepError({ message: error.message })

/** The order workflow's steps, each with its services, for the workflow's `settings`. */
export const make = (settings: Settings): Steps => {
  const layer = services(settings)

  const step = <A, E extends { readonly message: string }>(
    effect: Effect.Effect<A, E, Database | Email | Junction | Stripe | HttpClient.HttpClient>
  ) => effect.pipe(Effect.provide(layer), Effect.mapError(retryable))

  return {
    paymentOf: (quoteId) => step(paymentOf(quoteId)),
    refundPayment: (quoteId, why) => step(refundPayment(quoteId, why)),
    createJunctionOrder: (quoteId) => step(createJunctionOrder(quoteId)),
    cancelJunctionOrder: (quoteId, orderId) => step(cancelJunctionOrder(quoteId, orderId)),
    bookSlot: (quoteId, orderId) => step(bookSlot(quoteId, orderId)),
    emailRequisition: (quoteId, orderId) => step(emailRequisition(quoteId, orderId, settings.origin)),
    emailResults: (quoteId, results) => step(emailResults(quoteId, results)),
    advanceSandbox: (quoteId, from) =>
      advanceSandbox(quoteId, from, settings.origin).pipe(
        Effect.provide(layer),
        Effect.catch((error) =>
          Effect.as(Effect.logError(`quote ${quoteId}: the sandbox order wasn't moved on`, error), "failed")
        )
      )
  }
}
