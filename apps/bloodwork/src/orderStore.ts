// Orders and incidents in D1 (migrations/0002_orders.sql), read and written by the Worker (payments, get_order,
// reschedule, cancel_order) and by the order workflow's steps on the pool (src/orderSteps.ts), which binds the same
// database. The first payment to settle for a quote claims its row (`claimOrder`); every later one loses.
import { Clock, Effect, Option, Schema } from "effect"
import { SqlSchema } from "effect/sql"
import { Database, type Write } from "./database.ts"
import type { Appointment as JunctionAppointment } from "./junction.ts"
import { Stripe } from "./stripe.ts"

const RAILS = ["mpp", "x402", "card"] as const

export type Rail = (typeof RAILS)[number]

/** `drawn` once the sample is collected, `resulted` once final results are in (src/webhooks.ts). */
const ORDER_STATUSES = ["paid", "ordered", "booked", "drawn", "resulted", "cancelled", "failed"] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** A settled payment: its rail, its transaction hash or PaymentIntent, its amount and who paid. */
export interface Payment {
  readonly rail: Rail
  readonly id: string
  readonly amount_cents: number
  readonly payer: string | null
}

const Appointment = Schema.Struct({
  id: Schema.String,
  external_id: Schema.NullOr(Schema.String),
  start: Schema.String,
  /** Absent on appointments stored before it was kept. */
  end: Schema.optionalKey(Schema.String),
  timezone: Schema.String,
  site_code: Schema.NullOr(Schema.String),
  site_name: Schema.NullOr(Schema.String),
  address: Schema.Struct({
    line1: Schema.String,
    line2: Schema.NullOr(Schema.String),
    city: Schema.String,
    state: Schema.String,
    zip: Schema.String
  }),
  /** Set when the quote's own time wasn't open and another was booked. */
  changed: Schema.Boolean,
  /** When it was cancelled while the order stands: by the lab (a center closing), or as cancel_order begins. */
  cancelled_at: Schema.optionalKey(Schema.String)
})

export type Appointment = typeof Appointment.Type

const AppointmentJson = Schema.fromJsonString(Appointment)

const Dates = { expected_on: Schema.NullOr(Schema.String), latest_on: Schema.NullOr(Schema.String) }

/** One change of the dates results are expected by. */
export const TrackingUpdate = Schema.Struct({
  at: Schema.String,
  ...Dates,
  previous_expected_on: Schema.NullOr(Schema.String),
  previous_latest_on: Schema.NullOr(Schema.String),
  /** Who revised the estimate (Junction's order tracking: `lab`, `junction` or `patient`), and why. */
  source: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.NullOr(Schema.String))
})

/** What the order keeps of its result tracking (src/tracking.ts builds what get_order shows from it). */
const Tracking = Schema.Struct({
  /** Junction's turnaround for the order's tests, in calendar days from collection. */
  typical_days: Schema.NullOr(Schema.Finite),
  worst_days: Schema.NullOr(Schema.Finite),
  collected_at: Schema.NullOr(Schema.String),
  /** Junction's dates (YYYY-MM-DD), and the first `expected_on` it gave. */
  ...Dates,
  first_expected_on: Schema.NullOr(Schema.String),
  /** The names of the tests that have results. */
  resulted: Schema.Array(Schema.String),
  updates: Schema.Array(TrackingUpdate),
  /** When `results.late` was announced; null while results aren't late. */
  late_at: Schema.NullOr(Schema.String),
  /** The newest revision applied from Junction's order tracking; its dates then outrank the order's own. */
  revised_at: Schema.optionalKey(Schema.String),
  /** Each test's expected date (YYYY-MM-DD) from Junction's order tracking, by test name. */
  test_expected_on: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  as_of: Schema.String
})

export type Tracking = typeof Tracking.Type

const TrackingJson = Schema.fromJsonString(Tracking)

/** Junction's appointment as the order keeps it, at `site`. */
export const storedAppointment = (
  appointment: JunctionAppointment,
  site: string | null,
  changed: boolean
): Appointment => ({
  id: appointment.id,
  external_id: appointment.external_id,
  start: appointment.start_at,
  end: appointment.end_at,
  timezone: appointment.iana_timezone,
  site_code: site,
  site_name: appointment.location_name,
  address: {
    line1: appointment.address.first_line,
    line2: appointment.address.second_line,
    city: appointment.address.city,
    state: appointment.address.state,
    zip: appointment.address.zip_code
  },
  changed
})

/** A row of `orders`, its JSON columns decoded. */
const OrderRow = Schema.Struct({
  quote_id: Schema.String,
  status: Schema.Literals(ORDER_STATUSES),
  junction_user_id: Schema.NullOr(Schema.String),
  junction_order_id: Schema.NullOr(Schema.String),
  /** Junction's order transaction: groups the order with a redraw of it, and traces an unmatched result back. */
  junction_order_transaction_id: Schema.NullOr(Schema.String),
  /** When we asked Junction to cancel the order, so its cancellation isn't taken for the lab's. */
  junction_cancel_requested_at: Schema.NullOr(Schema.String),
  appointment: Schema.NullOr(AppointmentJson),
  payment_rail: Schema.Literals(RAILS),
  payment_id: Schema.String,
  amount_cents: Schema.Finite,
  payer: Schema.NullOr(Schema.String),
  refund_id: Schema.NullOr(Schema.String),
  refunded_at: Schema.NullOr(Schema.String),
  /** When Junction's final results came in; retention counts from it. */
  final_result_at: Schema.NullOr(Schema.String),
  tracking: Schema.NullOr(TrackingJson),
  created_at: Schema.String,
  updated_at: Schema.String
})

export type Order = typeof OrderRow.Type

/** A row this module wrote always decodes, so one that doesn't is a defect. */
const decoded = <A, E, R>(effect: Effect.Effect<A, E | Schema.SchemaError, R>) =>
  Effect.catchTag(effect, "SchemaError", (error) => Effect.die(error))

/** The order's payment, as it settled. */
export const orderPayment = (order: Order): Payment => ({
  rail: order.payment_rail,
  id: order.payment_id,
  amount_cents: order.amount_cents,
  payer: order.payer
})

const selectOrder =
  (quoteId: string): Write =>
  (sql) =>
    sql`SELECT * FROM orders WHERE quote_id = ${quoteId}`

/** The quote's order, or undefined. */
export const findOrder = Effect.fn("orderStore.findOrder")(function* (quoteId: string) {
  const sql = yield* Database

  const row = yield* SqlSchema.findOneOption({
    Request: Schema.String,
    Result: OrderRow,
    execute: (id) => selectOrder(id)(sql)
  })(quoteId).pipe(decoded)

  return Option.getOrUndefined(row)
})

/**
 * Claims the quote's order for `payment`, the first to settle. Answers the order, whether this payment is its
 * payment (false when another payment claimed it first; the same payment settling twice, from the webhook and the
 * return, is its payment both times), and whether this call created the order (once per order: the insert returns
 * the row only when it made it).
 */
export const claimOrder = Effect.fn("orderStore.claimOrder")(function* (quoteId: string, payment: Payment) {
  const sql = yield* Database
  const now = new Date(yield* Clock.currentTimeMillis).toISOString()

  const [inserted, claimed] = yield* sql.batch([
    sql`INSERT INTO orders (quote_id, status, payment_rail, payment_id, amount_cents, payer, created_at, updated_at)
       VALUES (${quoteId}, 'paid', ${payment.rail}, ${payment.id}, ${payment.amount_cents}, ${payment.payer}, ${now}, ${now}) ON CONFLICT (quote_id) DO NOTHING
       RETURNING quote_id`,
    selectOrder(quoteId)(sql)
  ])

  const order = yield* Schema.decodeUnknownEffect(OrderRow)(claimed[0]).pipe(decoded)

  return { order, won: order.payment_id === payment.id, created: inserted.length === 1 }
})

export interface OrderChanges {
  readonly status?: OrderStatus
  readonly junction_user_id?: string
  readonly junction_order_id?: string
  readonly junction_order_transaction_id?: string
  readonly junction_cancel_requested_at?: string
  readonly appointment?: Appointment
  readonly refund_id?: string
  readonly final_result_at?: string
  readonly tracking?: Tracking
}

/** Applies `changes` to the quote's order; a `refund_id` also stamps `refunded_at`. */
export const updateOrder =
  (quoteId: string, changes: OrderChanges): Write =>
  (sql) => {
    const now = new Date().toISOString()
    const sets: Array<string> = ["updated_at = ?"]
    const values: Array<string> = [now]

    const { appointment, tracking, ...plain } = changes

    const columns = {
      ...plain,
      appointment: appointment && Schema.encodeSync(AppointmentJson)(appointment),
      tracking: tracking && Schema.encodeSync(TrackingJson)(tracking)
    }

    for (const [column, value] of Object.entries(columns)) {
      if (value === undefined) continue
      sets.push(`${column} = ?`)
      values.push(value)

      if (column === "refund_id") {
        sets.push("refunded_at = ?")
        values.push(now)
      }
    }

    return sql.unsafe(`UPDATE orders SET ${sets.join(", ")} WHERE quote_id = ?`, [...values, quoteId])
  }

/** Records something a person has to deal with, unless the same kind is already open for the quote. */
export const raiseIncident = Effect.fn("orderStore.raiseIncident")(function* (
  kind: string,
  quoteId: string,
  detail: string
) {
  const sql = yield* Database
  const now = new Date(yield* Clock.currentTimeMillis).toISOString()

  yield* sql`INSERT INTO incidents (kind, quote_id, detail, created_at)
     SELECT ${kind}, ${quoteId}, ${detail}, ${now} WHERE NOT EXISTS
       (SELECT 1 FROM incidents WHERE kind = ${kind} AND quote_id = ${quoteId} AND resolved_at IS NULL)`
  yield* Effect.logError(`incident ${kind} quote=${quoteId}: ${detail}`)
})

export const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`

/**
 * A wallet payment can't be refunded automatically: staff send it back. `kind` keeps a duplicate payment apart from a
 * refund of the order's own payment.
 */
export const walletRefundIncident = (
  kind: "wallet_refund" | "duplicate_payment",
  quoteId: string,
  payment: Payment,
  why: string
) =>
  raiseIncident(
    kind,
    quoteId,
    `${why} Send ${usd(payment.amount_cents)} back by hand: ${payment.rail} payment ${payment.id} from ${payment.payer ?? "an unknown payer"}.`
  )

/**
 * Sends the order's payment back: a card is refunded through Stripe (once: a refund the order already has is kept) and
 * answers the refund's id to record; a wallet payment raises `wallet_refund` for staff and answers undefined.
 */
export const sendBack = Effect.fn("orderStore.sendBack")(function* (order: Order, why: string) {
  if (order.payment_rail === "card") {
    return order.refund_id ?? (yield* (yield* Stripe).refund(order.payment_id, `refund:${order.quote_id}`))
  }

  yield* walletRefundIncident("wallet_refund", order.quote_id, orderPayment(order), why)

  return undefined
})
