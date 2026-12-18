// The hourly cron's one-off emails (src/index.ts `scheduled`, judged at its `scheduledTime`). Each is claimed by setting
// its column (migrations/0009_reminders.sql) before it's sent, so it goes once even if the cron overlaps itself:
// - The day-before reminder: a booked draw starting within the next day, unless it was booked or moved in the last
//   12 hours (that email is fresh enough).
// - The expiring-quote nudge: a quote nobody consented to and nobody ordered, with 1 to 6 hours left, with the consent
//   link signed again.
// A failed send is an incident for staff; it isn't retried.
import { Config, Effect } from "effect"
import { Database } from "./database.ts"
import { sendExpiringEmail, sendReminderEmail } from "./email.ts"
import { findOrder, raiseIncident } from "./orderStore.ts"
import { findQuote, pageUrl } from "./quotes.ts"
import { signConsent, signRequisition } from "./token.ts"

const HOUR = 60 * 60 * 1000

const at = (ms: number) => new Date(ms).toISOString()

/** The day-before reminder for the quote's booked draw. */
const sendReminder = Effect.fn("reminders.sendReminder")(function* (quoteId: string, origin: string) {
  const [quote, order] = yield* Effect.all([findQuote(quoteId), findOrder(quoteId)], { concurrency: "unbounded" })

  if (quote?.contact_deleted_at !== null || !order?.appointment) return
  const appointment = order.appointment
  const requisition = `${origin}/requisitions/${quoteId}?t=${yield* signRequisition(quoteId)}`

  yield* sendReminderEmail(quote, appointment, requisition).pipe(
    Effect.catch((error) => raiseIncident("email_failed", quoteId, `The reminder email wasn't sent: ${error.message}`))
  )
})

/** The expiring-quote nudge, with the consent link signed again. */
const sendNudge = Effect.fn("reminders.sendNudge")(function* (id: string, now: number) {
  const quote = yield* findQuote(id)

  if (!quote) return

  const link = `${yield* pageUrl(id)}?t=${yield* signConsent(id, quote.email)}`
  const hours = Math.round((Date.parse(quote.expires_at) - now) / HOUR)

  yield* sendExpiringEmail(quote, link, hours).pipe(
    Effect.catch((error) => raiseIncident("email_failed", id, `The expiring-quote email wasn't sent: ${error.message}`))
  )
})

/** Claims and sends each day-before reminder due at `now`; answers how many were claimed. */
const reminders = Effect.fn("reminders.reminders")(function* (now: number) {
  const sql = yield* Database
  const origin = yield* Config.String("ORIGIN")

  const claimed = yield* sql<{ readonly quote_id: string }>`UPDATE orders SET reminder_sent_at = ${at(now)}
     WHERE reminder_sent_at IS NULL AND status = 'booked'
       AND json_extract(appointment, '$.start') BETWEEN ${at(now)} AND ${at(now + 24 * HOUR)}
       AND NOT EXISTS (SELECT 1 FROM quote_events e WHERE e.quote_id = orders.quote_id
         AND e.type IN ('appointment.booked', 'appointment.changed') AND e.created_at > ${at(now - 12 * HOUR)})
     RETURNING quote_id`

  yield* Effect.forEach(claimed, ({ quote_id }) => sendReminder(quote_id, origin), {
    concurrency: "unbounded",
    discard: true
  })

  return claimed.length
})

/** Claims and sends each expiring-quote nudge due at `now`; answers how many were claimed. */
const nudges = Effect.fn("reminders.nudges")(function* (now: number) {
  const sql = yield* Database

  const claimed = yield* sql<{ readonly id: string }>`UPDATE quotes SET expiry_nudged_at = ${at(now)}
     WHERE expiry_nudged_at IS NULL AND consented_at IS NULL AND contact_deleted_at IS NULL
       AND expires_at BETWEEN ${at(now + HOUR)} AND ${at(now + 6 * HOUR)} AND id NOT IN (SELECT quote_id FROM orders)
     RETURNING id`

  yield* Effect.forEach(claimed, ({ id }) => sendNudge(id, now), { concurrency: "unbounded", discard: true })

  return claimed.length
})

/** Sends what's due at `now`; answers how many of each. */
export const remind = Effect.fn("reminders")(function* (now: number) {
  return { reminders: yield* reminders(now), nudges: yield* nudges(now) }
})
