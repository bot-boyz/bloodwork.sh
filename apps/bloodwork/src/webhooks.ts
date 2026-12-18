// Junction's webhooks (`POST /webhooks/junction`), signed by Svix with JUNCTION_WEBHOOK_SECRET and applied once per
// `svix-id`: `labtest.order.updated`, `labtest.appointment.updated`, `labtest.result.critical` and
// `labtest.match_review.created` (a result Junction couldn't match to an order: an incident for staff) and
// `labtest.order_tracking.updated` (a revised ETA, applied from the delivery's own snapshot). Any other delivery only says
// which order moved: each handler reads the order, appointment or results from Junction again, then updates the order
// row, appends to the quote's event log and signals the order's workflow (src/orders.ts): the requisition is made
// (`RequisitionCreated`), the sample is drawn (`Drawn`), final results are in (`ResultsReady`, with the patient's signed
// link to the report; partial results don't count). A critical result appends `results.critical` with the flagged
// markers' names and flag, never a value. The quote is the delivery's `client_user_id` (our id for the Junction user),
// else the order its data names. Under `alchemy dev`, `simulate` moves an order on in Junction's sandbox and hands
// this handler the webhooks Junction would send, signed with the dev secret.
import { Clock, Config, Effect, Option, Redacted, Schema } from "effect"
import { quoteEvent } from "./analytics.ts"
import { batch, Database, write } from "./database.ts"
import { sendAppointmentCancelledEmail, sendMovedEmail, sendSampleReceivedEmail } from "./email.ts"
import { bodyText } from "./errors.ts"
import { announce } from "./events.ts"
import { Junction, JunctionError, OrderTracking, type OrderTracking as Snapshot, type Simulation } from "./junction.ts"
import { findOrder, type Order, raiseIncident, storedAppointment, updateOrder } from "./orderStore.ts"
import { Orders } from "./orders.ts"
import { appendEvent, findQuote, hasEvent, type Quote, QUOTE_ID } from "./quotes.ts"
import { resultsLink, resultsOf } from "./results.ts"
import { signedHeaders, verify } from "./standardWebhooks.ts"
import { signShare } from "./token.ts"
import { applyTrackingSnapshot, refreshTracking } from "./tracking.ts"

/** The patient's emailed link to their report lasts until retention deletes their contact details. */
const PATIENT_LINK_DAYS = 90

/** Now, as an ISO timestamp. */
const nowIso = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())

/**
 * Emails the quote's patient with `sendTo`; a failure (finding the quote, or sending) is an incident for staff, never
 * the webhook's.
 */
const email = <E extends { readonly message: string }, R>(
  quoteId: string,
  what: string,
  sendTo: (quote: Quote) => Effect.Effect<unknown, E, R>
) =>
  Effect.flatMap(findQuote(quoteId), (quote) => (quote ? Effect.asVoid(sendTo(quote)) : Effect.void)).pipe(
    Effect.catch((error) => raiseIncident("email_failed", quoteId, `The ${what} email wasn't sent: ${error.message}`))
  )

/**
 * Where the lab or Junction ends an order itself: cancelled, a sample the lab couldn't process, or (with redraws
 * enabled for the team) final results with some missing and a redraw order made in the same transaction.
 */
const ENDED = /\.(cancelled|sample_error|redraw_available)$/

const OPEN: ReadonlySet<Order["status"]> = new Set(["paid", "ordered", "booked", "drawn"])

/** How long after its appointment an order is still rechecked. */
const RECHECK_DAYS = 30

/**
 * The order moved at Junction: signal each step it has passed that the workflow hasn't heard of yet. An order the lab
 * or Junction ended isn't ours to settle: staff decide what the patient is owed (a refund, a redraw); our own
 * cancellations are marked. The sample is with the lab once the order is past collecting it. While the order is open,
 * the tracker follows what Junction says now: its turnaround days, its dates, which tests have results.
 */
const orderUpdated = Effect.fn("webhooks.orderUpdated")(function* (order: Order, orderId: string, now?: number) {
  const quoteId = order.quote_id
  const current = yield* (yield* Junction).getOrder(orderId)
  const orders = yield* Orders
  const events = [...current.events, current.last_event]
  const reached = (pattern: RegExp) => events.find((e) => pattern.test(e.status))
  const done: Array<string> = []
  let status = order.status

  if (!order.junction_order_transaction_id && current.order_transaction) {
    yield* write(updateOrder(quoteId, { junction_order_transaction_id: current.order_transaction.id }))
  }

  const ended = ENDED.exec(current.last_event.status)?.[1]

  if (ended && OPEN.has(status) && !(ended === "cancelled" && order.junction_cancel_requested_at)) {
    yield* raiseIncident(
      `junction_${ended}`,
      quoteId,
      `Junction order ${orderId} is ${current.last_event.status} (since ${current.last_event.created_at}), and not by us; our order is still ${status}.`
    )
    done.push(`incident: ${ended}`)
  }

  const requisition = reached(/\.requisition_created$/)

  if (requisition && (status === "paid" || status === "ordered")) {
    yield* orders.requisitionCreated(quoteId, requisition.created_at)
    done.push("requisition-created")
  }

  const drawn = reached(/^(sample_with_lab|completed)\./)

  if (drawn && (status === "ordered" || status === "booked")) {
    yield* orders.drawn(quoteId, drawn.created_at)
    yield* write(updateOrder(quoteId, { status: "drawn" }))
    status = "drawn"
    done.push("drawn")
    yield* email(quoteId, "sample-received", (quote) => sendSampleReceivedEmail(quote, current.expected_result_by_date))
  }

  if (status !== "cancelled" && status !== "failed" && status !== "resulted") {
    done.push(
      ...(yield* refreshTracking(quoteId, current, {
        collectedAt: drawn?.created_at,
        ...(now === undefined ? {} : { now })
      }))
    )
  }

  if (reached(/^completed\./) && status === "drawn" && !order.final_result_at) {
    const results = yield* resultsOf(orderId)

    if (results?.metadata.status === "final") {
      const { url: link } = yield* resultsLink(quoteId, PATIENT_LINK_DAYS)
      const share = `${yield* Config.String("ORIGIN")}/results/${quoteId}/share?t=${yield* signShare(quoteId)}`
      yield* orders.resultsReady(quoteId, results.metadata.date_reported, link, share)
      yield* write(updateOrder(quoteId, { status: "resulted", final_result_at: yield* nowIso }))
      yield* quoteEvent(quoteId, "results_ready")
      done.push("results-ready")
    }
  }

  return done.length > 0 ? done.join(", ") : `nothing new (${current.last_event.status})`
})

const QuoteIdRow = Schema.Struct({ quote_id: Schema.String })

/** The quote ids an `SELECT quote_id` answers; its rows always decode, so one that doesn't is a defect. */
const quoteIds = (rows: ReadonlyArray<unknown>) =>
  Schema.decodeUnknownEffect(Schema.Array(QuoteIdRow))(rows).pipe(Effect.orDie)

/**
 * The hourly cron's pass over orders whose appointment has passed and whose results aren't in: each is read from
 * Junction again as its webhook would have it, so a missed webhook, an estimate Junction recalculated (which sends
 * none) and a late result are all noticed. One order at a time bounds the sweep's calls to Junction, and one that
 * fails is logged and passed over. Answers how many orders it read.
 */
export const recheckOrders = Effect.fn("webhooks.recheckOrders")(function* (now: number) {
  const sql = yield* Database

  const results = yield* quoteIds(
    yield* sql`SELECT quote_id FROM orders
     WHERE status IN ('booked', 'drawn') AND junction_order_id IS NOT NULL
       AND json_extract(appointment, '$.start') BETWEEN ${new Date(now - RECHECK_DAYS * 86_400_000).toISOString()} AND ${new Date(now).toISOString()} LIMIT 200`
  )

  yield* Effect.forEach(
    results,
    ({ quote_id }) =>
      findOrder(quote_id).pipe(
        Effect.flatMap((order) =>
          order?.junction_order_id ? orderUpdated(order, order.junction_order_id, now) : Effect.void
        ),
        Effect.catch((error) => Effect.logError(`quote ${quote_id}: the order wasn't rechecked`, error))
      ),
    { discard: true }
  )

  return results.length
})

/**
 * The appointment changed at Junction: moved by the lab (the order keeps Junction's time and center), or cancelled by it
 * (a center closing; the order stands, `appointment.cancelled` says so, and reschedule books another time). Either way
 * the patient is emailed with the calendar invite updated. Changes our own calls made are already stored, so they're
 * unchanged here; an order not booked yet has its appointment stored by the workflow's booking step.
 */
const appointmentUpdated = Effect.fn("webhooks.appointmentUpdated")(function* (order: Order, orderId: string) {
  const stored = order.appointment

  if (!stored) return "not booked yet"

  if (order.status !== "booked") return `order ${order.status}`
  const current = yield* (yield* Junction).getAppointment(orderId)

  if (current.event_status === "cancelled") {
    if (stored.cancelled_at !== undefined || current.id !== stored.id) return "cancelled"
    const appointment = { ...stored, cancelled_at: yield* nowIso }

    yield* batch([
      updateOrder(order.quote_id, { appointment }),
      appendEvent(order.quote_id, { type: "appointment.cancelled", data: { appointment } })
    ])
    yield* announce(order.quote_id)
    yield* email(order.quote_id, "appointment-cancelled", (quote) => sendAppointmentCancelledEmail(quote, appointment))

    return "appointment.cancelled"
  }

  if (current.start_at === stored.start && current.location_name === stored.site_name) return "unchanged"
  const sameSite = current.location_name === stored.site_name

  const appointment = {
    ...storedAppointment(current, sameSite ? stored.site_code : null, false),
    id: stored.id,
    external_id: current.external_id ?? stored.external_id
  }

  yield* batch([
    updateOrder(order.quote_id, { appointment }),
    appendEvent(order.quote_id, { type: "appointment.changed", data: { appointment } })
  ])
  yield* announce(order.quote_id)
  yield* email(order.quote_id, "moved-appointment", (quote) => sendMovedEmail(quote, appointment, "lab"))

  return "appointment.changed"
})

/** A critical result: `results.critical` once, with each flagged marker's name, LOINC and flag. */
const resultCritical = Effect.fn("webhooks.resultCritical")(function* (order: Order, orderId: string) {
  const critical = (yield* resultsOf(orderId))?.results.filter((r) => r.interpretation === "critical") ?? []

  if (critical.length === 0) return "no critical result"

  if (yield* hasEvent(order.quote_id, "results.critical")) return "already sent"

  yield* write(
    appendEvent(order.quote_id, {
      type: "results.critical",
      data: { markers: critical.map((r) => ({ name: r.name, loinc: r.loinc, interpretation: "critical" as const })) }
    })
  )
  yield* announce(order.quote_id)

  return "results.critical"
})

/** The delivery types an order's handler applies. */
const HANDLED = new Set(["labtest.order.updated", "labtest.appointment.updated", "labtest.result.critical"])

/** The handler of a delivery type in `HANDLED`. */
const handle = (eventType: string, order: Order, orderId: string) => {
  switch (eventType) {
    case "labtest.order.updated":
      return orderUpdated(order, orderId)
    case "labtest.appointment.updated":
      return appointmentUpdated(order, orderId)
    default:
      return resultCritical(order, orderId)
  }
}

/** What a delivery says: its type, and which quote (`client_user_id`) or Junction order (`data`) it's about. */
const Delivery = Schema.fromJsonString(
  Schema.Struct({
    event_type: Schema.String,
    client_user_id: Schema.optional(Schema.NullOr(Schema.String)),
    data: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          id: Schema.optional(Schema.NullOr(Schema.String)),
          order_id: Schema.optional(Schema.NullOr(Schema.String)),
          /** On `labtest.match_review.created`: why the result wasn't matched. */
          decision_code: Schema.optional(Schema.NullOr(Schema.String))
        })
      )
    )
  })
)

/**
 * The order a delivery is about: its `client_user_id` is the quote id, else its data names Junction's order (an
 * order's own delivery carries the order as its data).
 */
const orderOf = Effect.fn("webhooks.orderOf")(function* (delivery: typeof Delivery.Type) {
  const quoteId = delivery.client_user_id

  if (quoteId && QUOTE_ID.test(quoteId)) return yield* findOrder(quoteId)

  const orderId =
    delivery.data?.order_id ?? (delivery.event_type === "labtest.order.updated" ? delivery.data?.id : undefined)

  if (!orderId) return undefined
  const sql = yield* Database
  const [row] = yield* quoteIds(yield* sql`SELECT quote_id FROM orders WHERE junction_order_id = ${orderId}`)

  return row ? yield* findOrder(row.quote_id) : undefined
})

/**
 * `labtest.match_review.created`: a lab result Junction couldn't attach to an order (a patient drawn on a cancelled or
 * completed order's requisition, a mismatched name) waits for review in its Dashboard, where it's accepted onto an
 * order or rejected. The delivery names the result and, when Junction knows the patient, our quote.
 */
const matchReview = Effect.fn("webhooks.matchReview")(function* (delivery: typeof Delivery.Type) {
  const resultId = delivery.data?.id ?? "unknown"
  const quoteId = delivery.client_user_id

  yield* raiseIncident(
    "unmatched_result",
    quoteId && QUOTE_ID.test(quoteId) ? quoteId : `result:${resultId}`,
    `Junction couldn't match a lab result to an order (result ${resultId}, ${delivery.data?.decision_code ?? "no reason given"}). Review it in Junction's Dashboard.`
  )

  return "incident: unmatched result"
})

const TRACKING_UPDATED = "labtest.order_tracking.updated"

/** A tracking delivery's data is Junction's whole tracking snapshot, the same shape its tracking endpoint answers. */
const TrackingDelivery = Schema.fromJsonString(Schema.Struct({ data: OrderTracking }))

/**
 * `labtest.order_tracking.updated`: Junction recorded a revised ETA. The delivery's snapshot is applied as it is (the
 * sandbox serves no tracking endpoint to re-read); one older than the last applied changes nothing (src/tracking.ts).
 */
const trackingUpdated = (order: Order, body: string) => {
  const delivery = Schema.decodeOption(TrackingDelivery)(body)

  return Option.isSome(delivery)
    ? applyTrackingSnapshot(order.quote_id, delivery.value.data)
    : Effect.succeed("not a tracking snapshot")
}

/** What a verified delivery does: by its type, to the order it names. */
const applied = Effect.fn("webhooks.applied")(function* (
  delivery: typeof Delivery.Type,
  order: Order | undefined,
  body: string
) {
  const eventType = delivery.event_type

  if (eventType === "labtest.match_review.created") return yield* matchReview(delivery)

  if (eventType === TRACKING_UPDATED) return order ? yield* trackingUpdated(order, body) : "no such order"

  if (!HANDLED.has(eventType)) return "ignored"

  return order?.junction_order_id ? yield* handle(eventType, order, order.junction_order_id) : "no such order"
})

/** `POST /webhooks/junction`: 400 unless Svix's signature checks out; otherwise what was done, once per svix-id. */
export const junctionWebhook = Effect.fn("webhooks.junctionWebhook")(function* (request: Request) {
  const body = yield* bodyText(request)
  const secret = yield* Config.Redacted("JUNCTION_WEBHOOK_SECRET")

  if (!(yield* verify(Redacted.value(secret), "svix", request.headers, body))) {
    return Response.json({ error: "The signature doesn't check out." }, { status: 400 })
  }

  const svixId = request.headers.get("svix-id")!
  const sql = yield* Database

  if ((yield* sql`SELECT 1 FROM junction_webhooks WHERE svix_id = ${svixId}`).length > 0) {
    return Response.json({ outcome: "duplicate" })
  }

  const delivery = Schema.decodeOption(Delivery)(body)

  if (Option.isNone(delivery)) return Response.json({ error: "The body isn't a Junction event." }, { status: 400 })
  const eventType = delivery.value.event_type
  const order = HANDLED.has(eventType) || eventType === TRACKING_UPDATED ? yield* orderOf(delivery.value) : undefined
  const outcome = yield* applied(delivery.value, order, body)

  yield* sql`INSERT INTO junction_webhooks (svix_id, event_type, received_at) VALUES (${svixId}, ${eventType}, ${yield* nowIso}) ON CONFLICT DO NOTHING`
  yield* Effect.log(`junction webhook ${svixId} ${eventType} quote=${order?.quote_id ?? "-"}: ${outcome}`)

  return Response.json({ outcome })
})

/** The sandbox statuses the dev seam moves an order to. */
const SIMULATED = {
  requisition_created: "received.walk_in_test.requisition_created",
  partial_results: "sample_with_lab.walk_in_test.partial_results",
  completed: "completed.walk_in_test.completed"
} as const

export type SimulatedStatus = keyof typeof SIMULATED

export const isSimulatedStatus = (status: string): status is SimulatedStatus => status in SIMULATED

/**
 * Hands `junctionWebhook` a delivery of `type` about the order, signed like Svix's with the webhook secret (the dev
 * one, under `alchemy dev`). Its answer is our own `Response.json`, whose text can't fail to read.
 */
const deliver = Effect.fn("webhooks.deliver")(function* (
  type: string,
  quoteId: string,
  orderId: string,
  snapshot?: Snapshot
) {
  const body = JSON.stringify({ event_type: type, client_user_id: quoteId, data: snapshot ?? { order_id: orderId } })
  const secret = yield* Config.Redacted("JUNCTION_WEBHOOK_SECRET")
  const headers = yield* signedHeaders(Redacted.value(secret), "svix", `msg_dev_${crypto.randomUUID()}`, body)
  const origin = yield* Config.String("ORIGIN")

  const response = yield* junctionWebhook(new Request(`${origin}/webhooks/junction`, { method: "POST", headers, body }))

  return { type, status: response.status, answer: yield* bodyText(response) }
})

/**
 * Dev only: moves the quote's order to `status` in Junction's sandbox, then hands `junctionWebhook` the deliveries
 * Junction would send, signed like Svix's: `labtest.order.updated`, then (Junction sends it after the order's update)
 * `labtest.result.critical` for a critical result.
 */
export const simulate = Effect.fn("webhooks.simulate")(function* (
  orderId: string,
  quoteId: string,
  status: SimulatedStatus,
  simulation: Simulation
) {
  yield* (yield* Junction).simulate(orderId, SIMULATED[status], simulation)

  const types = [
    "labtest.order.updated",
    ...(simulation.interpretation === "critical" ? ["labtest.result.critical"] : [])
  ]

  return yield* Effect.forEach(types, (type) => deliver(type, quoteId, orderId))
})

/**
 * Dev only: cancels the order's appointment in Junction's sandbox as a lab would (a center closing), then hands
 * `junctionWebhook` the `labtest.appointment.updated` delivery Junction would send.
 */
export const simulateAppointmentCancelled = Effect.fn("webhooks.simulateAppointmentCancelled")(function* (
  orderId: string,
  quoteId: string
) {
  const junction = yield* Junction
  const [reason] = yield* junction.cancellationReasons

  if (!reason) return yield* new JunctionError({ status: 502, message: "Junction offers no cancellation reason" })
  yield* junction.cancelAppointment(orderId, reason.id, "Simulated: the center closed")

  return yield* deliver("labtest.appointment.updated", quoteId, orderId)
})

/**
 * Dev only: cancels the order in Junction's sandbox as the lab or Junction would (unmarked, so it isn't ours), then
 * hands `junctionWebhook` the `labtest.order.updated` delivery Junction would send.
 */
export const simulateOrderCancelled = Effect.fn("webhooks.simulateOrderCancelled")(function* (
  orderId: string,
  quoteId: string
) {
  yield* (yield* Junction).cancelOrder(orderId)

  return yield* deliver("labtest.order.updated", quoteId, orderId)
})

/**
 * Dev only: refreshes the order's tracking as if Junction's order now gave these dates (the sandbox's never move). The
 * next recheck reads Junction's own again.
 */
export const simulateEta = Effect.fn("webhooks.simulateEta")(function* (
  orderId: string,
  quoteId: string,
  expectedOn: string,
  latestOn: string
) {
  const current = yield* (yield* Junction).getOrder(orderId)

  return yield* refreshTracking(quoteId, {
    ...current,
    expected_result_by_date: expectedOn,
    worst_case_result_by_date: latestOn
  })
})

/**
 * Dev only: hands `junctionWebhook` the `labtest.order_tracking.updated` delivery Junction would send with `snapshot`,
 * since the sandbox has no order tracking.
 */
export const simulateTracking = (quoteId: string, snapshot: Snapshot) =>
  deliver(TRACKING_UPDATED, quoteId, snapshot.order_id, snapshot)
