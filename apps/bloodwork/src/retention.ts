// Retention, run by the hourly cron (src/index.ts `scheduled`, judged at its `scheduledTime`, which
// /cdn-cgi/handler/scheduled?time=<ms> sets under `alchemy dev`), so no one's details outlive their use:
// - A quote never ordered is deleted, with its events and subscriptions, 30 days after it expired.
// - An order's patient contact details are deleted 90 days after its final results, 90 days after it ended without
//   them (cancelled or failed), or 180 days after its last change if it never got that far (the draw never happened):
//   the quote's names, date of birth, email, phone, ZIP and address; the patient in its `quote.updated` events; a card
//   payer's email on the order; the email in its incidents.
// - An order is deleted 7 years after its last change (its own or its quote's; kept that long for accounting), with
//   everything keyed to its quote: the quote (its consents), its events (critical-result flags included), event
//   subscriptions and deliveries, and incidents.
// What's kept after contact details are deleted holds no name or contact details, but it still names the tests
// ordered and any critical-result flags, so it's health data keyed to Junction's ids and the email hash. The order's workflow journal stays in its Durable Object on the cluster pool
// (Junction's ids, the payment, the booked time): the pool's gateway (src/orders.ts) can start, read, signal and
// interrupt a run, not delete one. Junction keeps its own copy of the patient under its user, which isn't ours to
// delete.
import { Effect } from "effect"
import { batch, Database, type Write } from "./database.ts"

const DAY = 24 * 60 * 60 * 1000

const ago = (now: number, days: number) => new Date(now - days * DAY).toISOString()

/** Every table keyed to a quote, besides `quotes` itself. */
const KEYED_TO_QUOTE = ["event_deliveries", "event_subscriptions", "quote_events", "incidents", "orders"]

/** Deletes the quote and everything keyed to it, its order included. */
const forget = (id: string) =>
  batch([
    ...KEYED_TO_QUOTE.map(
      (table): Write =>
        (sql) =>
          sql.unsafe(`DELETE FROM ${table} WHERE quote_id = ?`, [id])
    ),
    (sql) => sql`DELETE FROM quotes WHERE id = ${id}`
  ])

/** Deletes up to 100 quotes that expired 30 days ago without an order; answers how many. */
const unordered = Effect.fn("retention.unordered")(function* (now: number) {
  const sql = yield* Database

  const rows = yield* sql<{
    readonly id: string
  }>`SELECT id FROM quotes WHERE expires_at < ${ago(now, 30)} AND id NOT IN (SELECT quote_id FROM orders) LIMIT 100`

  for (const { id } of rows) yield* forget(id)

  return rows.length
})

/** Deletes up to 100 orders, with their quotes, 7 years after their last change; answers how many. */
const expiredOrders = Effect.fn("retention.expiredOrders")(function* (now: number) {
  const sql = yield* Database
  const cutoff = new Date(now)
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 7)

  const rows = yield* sql<{
    readonly quote_id: string
  }>`SELECT o.quote_id FROM orders o JOIN quotes q ON q.id = o.quote_id
     WHERE max(o.updated_at, q.updated_at) < ${cutoff.toISOString()} LIMIT 100`

  for (const { quote_id } of rows) yield* forget(quote_id)

  return rows.length
})

/**
 * Deletes the contact details of up to 100 ordered patients whose order is done with them: 90 days after the final
 * results or the order's end (cancelled, failed), 180 days after its last change otherwise. Answers how many.
 */
const ordered = Effect.fn("retention.ordered")(function* (now: number) {
  const sql = yield* Database
  const at = new Date(now).toISOString()

  const rows = yield* sql<{
    readonly id: string
    readonly email: string
  }>`SELECT q.id, q.email FROM orders o JOIN quotes q ON q.id = o.quote_id
     WHERE q.contact_deleted_at IS NULL AND (
       (o.final_result_at IS NOT NULL AND o.final_result_at < ${ago(now, 90)})
       OR (o.final_result_at IS NULL AND o.status IN ('cancelled', 'failed') AND o.updated_at < ${ago(now, 90)})
       OR (o.final_result_at IS NULL AND o.updated_at < ${ago(now, 180)}))
     LIMIT 100`

  for (const { id, email } of rows) {
    yield* batch([
      (sql) =>
        sql`UPDATE quotes SET first_name = '', last_name = '', dob = '', email = '', phone = '', zip = '', address = NULL,
           contact_deleted_at = ${at} WHERE id = ${id}`,
      (sql) =>
        sql`UPDATE quote_events SET data = json_remove(data, '$.quote.patient') WHERE quote_id = ${id} AND type = 'quote.updated'`,
      (sql) => sql`UPDATE orders SET payer = NULL WHERE quote_id = ${id} AND payment_rail = 'card'`,
      (sql) => sql`UPDATE incidents SET detail = replace(detail, ${email}, '[deleted]') WHERE quote_id = ${id}`
    ])
  }

  return rows.length
})

/** One retention pass; answers how many unordered quotes went, how many patients' details and how many orders. */
export const retention = Effect.fn("retention")(function* (now: number) {
  return {
    quotes: yield* unordered(now),
    patients: yield* ordered(now),
    orders: yield* expiredOrders(now)
  }
})
