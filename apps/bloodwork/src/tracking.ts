// Result tracking: where an order is and when its results are expected, as get_order's `order.tracking` and in the
// payload of four events (src/events.ts). The dates are Junction's: an order's `expected_result_by_date` and
// `worst_case_result_by_date` (collection plus the 90-day p90 and p95 of its tests' turnaround, in calendar days), and
// before the draw a projection from the booked appointment's day. The order row keeps what Junction last said
// (`orders.tracking`, src/orderStore.ts); `refreshTracking` compares Junction's order with it and, where they differ,
// rewrites it and appends the events in one batch: `sample.collected` (the order became drawn), `results.eta_changed`
// (either date moved), `results.partial` (more tests have results, by Junction's `source_markers`) and `results.late`
// (the worst-case date passed without final results; once, with a `results_overdue` incident for staff). The patient is
// emailed when the expected date moves later and when results are late. It runs from Junction's webhooks and from the
// hourly cron (src/webhooks.ts), since Junction recalculates its estimates without a webhook. A snapshot of Junction's
// order tracking (`labtest.order_tracking.updated`) is a revision: `applyTrackingSnapshot` sets the expected date with
// its source and reason and each test's date, and from then on the order's own expected date no longer replaces it.
import { Clock, Effect, Schema } from "effect"
import { batch, Database } from "./database.ts"
import { sendDelayEmail } from "./email.ts"
import { announce } from "./events.ts"
import { Junction, orAbsent, type Order as JunctionOrder, type OrderTracking } from "./junction.ts"
import {
  findOrder,
  type Order,
  raiseIncident,
  type Tracking as Stored,
  TrackingUpdate,
  updateOrder
} from "./orderStore.ts"
import { appendEvent, findQuote, type Quote, type QuoteEvent } from "./quotes.ts"

const DAY = 86_400_000

const STEPS = ["ordered", "booked", "drawn", "results"] as const

const Day = Schema.NullOr(Schema.String).annotate({ description: "A calendar date, YYYY-MM-DD." })

/** What get_order shows as `order.tracking`, and what the tracking events carry. */
export const Tracking = Schema.Struct({
  steps: Schema.Array(
    Schema.Struct({
      key: Schema.Literals(STEPS),
      state: Schema.Literals(["done", "current", "upcoming"]),
      at: Schema.NullOr(Schema.String).annotate({ description: "When it happened (ISO 8601, UTC); null until then." })
    })
  ).annotate({
    description: "The order's steps in order: placed with the lab, draw booked, sample drawn, results in."
  }),
  results: Schema.Struct({
    status: Schema.Literals(["unknown", "projected", "on_track", "revised", "late", "in"]).annotate({
      description:
        "projected: before the draw, the appointment's day plus the usual days. on_track: the lab's dates since the draw. revised: expected_on moved from first_expected_on. late: latest_on has passed without final results. in: final results are in. unknown: no estimate."
    }),
    expected_on: Day.annotate({ description: "The date 9 in 10 such results are in by (YYYY-MM-DD)." }),
    latest_on: Day.annotate({ description: "The date 19 in 20 such results are in by (YYYY-MM-DD)." }),
    first_expected_on: Day,
    basis: Schema.String.annotate({
      description:
        "historical: the dates come from the lab's usual turnaround. Otherwise who last revised them (lab, junction or patient); updates carries the reason."
    }),
    turnaround_days: Schema.Struct({
      typical: Schema.NullOr(Schema.Finite),
      worst: Schema.NullOr(Schema.Finite)
    }).annotate({ description: "Calendar days from the draw to results for these tests at this lab." })
  }),
  tests: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      status: Schema.Literals(["pending", "resulted"]),
      expected_on: Schema.optionalKey(
        Day.annotate({ description: "When this test's result is expected, once the lab says." })
      )
    })
  ).annotate({ description: "Each ordered test, and whether the lab has reported results for it." }),
  updates: Schema.Array(TrackingUpdate).annotate({ description: "Every change of the dates, oldest first." }),
  as_of: Schema.String
})

export type Tracking = typeof Tracking.Type

const EMPTY: Omit<Stored, "as_of"> = {
  typical_days: null,
  worst_days: null,
  collected_at: null,
  expected_on: null,
  latest_on: null,
  first_expected_on: null,
  resulted: [],
  updates: [],
  late_at: null
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

const addDays = (day: string, days: number) => dayOf(Date.parse(day) + Math.ceil(days) * DAY)

/** The calendar date of an instant where it happens (an appointment at its center). */
const localDay = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso)
  )

const StepTime = Schema.Struct({ type: Schema.String, at: Schema.String })

interface StepTimes {
  readonly ordered: string | null
  readonly booked: string | null
}

/** When the order was placed with the lab and when its draw was booked, from the quote's event log. */
const stepTimes = Effect.fn("tracking.stepTimes")(function* (quoteId: string) {
  const sql = yield* Database

  const results = yield* Schema.decodeUnknownEffect(Schema.Array(StepTime))(
    yield* sql`SELECT type, MIN(created_at) AS at FROM quote_events
     WHERE quote_id = ${quoteId} AND type IN ('order.placed', 'appointment.booked') GROUP BY type`
  ).pipe(Effect.orDie)

  const at = (type: string) => results.find((r) => r.type === type)?.at ?? null

  const times: StepTimes = { ordered: at("order.placed"), booked: at("appointment.booked") }

  return times
})

/** The dates to show: Junction's once it gives them, else the appointment's day plus the usual days. */
const datesOf = (order: Order, stored: Omit<Stored, "as_of">, now: number) => {
  if (order.status === "resulted")
    return { status: "in" as const, expected_on: stored.expected_on, latest_on: stored.latest_on }

  if (stored.expected_on !== null) {
    const status =
      stored.latest_on !== null && dayOf(now) > stored.latest_on
        ? ("late" as const)
        : stored.expected_on === stored.first_expected_on
          ? ("on_track" as const)
          : ("revised" as const)

    return { status, expected_on: stored.expected_on, latest_on: stored.latest_on }
  }

  const appointment = order.appointment

  if (appointment && appointment.cancelled_at === undefined && stored.typical_days !== null) {
    const day = localDay(appointment.start, appointment.timezone)

    return {
      status: "projected" as const,
      expected_on: addDays(day, stored.typical_days),
      latest_on: stored.worst_days === null ? null : addDays(day, stored.worst_days)
    }
  }

  return { status: "unknown" as const, expected_on: null, latest_on: null }
}

/** Each step is done once the order's status is past it; the first that isn't is the current one. */
const view = (quote: Quote, order: Order, times: StepTimes, now: number): Tracking | null => {
  if (order.status === "cancelled" || order.status === "failed") return null
  const stored = order.tracking ?? EMPTY
  const resulted = new Set(stored.resulted)

  const at = {
    ordered: order.status === "paid" ? null : times.ordered,
    booked: order.appointment ? times.booked : null,
    drawn: stored.collected_at,
    results: order.final_result_at
  }

  const reached = { ordered: 1, booked: 2, drawn: 3, results: 4 }
  const passed = { paid: 0, ordered: 1, booked: 2, drawn: 3, resulted: 4 }[order.status]

  return {
    steps: STEPS.map((key) => ({
      key,
      state: reached[key] <= passed ? "done" : reached[key] === passed + 1 ? "current" : "upcoming",
      at: reached[key] <= passed ? at[key] : null
    })),
    results: {
      ...datesOf(order, stored, now),
      first_expected_on: stored.first_expected_on,
      basis: stored.updates.findLast((u) => u.source !== undefined)?.source ?? "historical",
      turnaround_days: { typical: stored.typical_days, worst: stored.worst_days }
    },
    tests: quote.markers.map((m) => {
      const expected_on = stored.test_expected_on?.[m.name]
      const status = order.status === "resulted" || resulted.has(m.name) ? "resulted" : "pending"

      return expected_on === undefined ? { name: m.name, status } : { name: m.name, status, expected_on }
    }),
    updates: stored.updates,
    as_of: order.tracking?.as_of ?? order.updated_at
  }
}

/** The order's tracking as get_order shows it, at `now`; null for an order that was cancelled or couldn't be placed. */
export const trackingOf = Effect.fn("tracking.trackingOf")(function* (quote: Quote, order: Order, now?: number) {
  return view(quote, order, yield* stepTimes(quote.id), now ?? (yield* Clock.currentTimeMillis))
})

/** The quote's tests that have results at Junction, by the marker each result belongs to. */
const resultedTests = Effect.fn("tracking.resultedTests")(function* (quote: Quote, orderId: string) {
  const results = yield* orAbsent((yield* Junction).results(orderId))
  const ids = new Set(results?.results.flatMap((r) => r.source_markers?.map((s) => s.marker_id) ?? []))

  return quote.markers.filter((m) => ids.has(m[quote.lab]?.id ?? -1)).map((m) => m.name)
})

type TrackingEvent = Extract<QuoteEvent, { readonly data: { readonly tracking: Tracking } }>

/** Emails the patient about a delay; a failure is an incident for staff. */
const emailDelay = Effect.fn("tracking.emailDelay")(function* (
  quote: Quote,
  delay: Parameters<typeof sendDelayEmail>[1]
) {
  if (quote.contact_deleted_at !== null) return

  yield* sendDelayEmail(quote, delay).pipe(
    Effect.catch((error) => raiseIncident("email_failed", quote.id, `The delay email wasn't sent: ${error.message}`))
  )
})

/** A revision from Junction's order tracking, its dates already calendar days at the appointment's center. */
type Revision = {
  readonly at: string
  readonly expected_on: string | null
  readonly source: string
  readonly reason: string | null
  readonly tests: Readonly<Record<string, string>>
}

/**
 * Brings the order's tracking up to what Junction's order says at `now`, and announces what changed. `collectedAt` is
 * when Junction says the sample reached the lab, for an order that just became drawn; `revision` is a revision from
 * Junction's order tracking. Answers the events it appended. A revision's date stands until the next revision (the
 * order's own date is the lab's usual turnaround); Junction's tracking revises only the expected date, so the worst
 * case is never earlier than it.
 */
export const refreshTracking = Effect.fn("tracking.refreshTracking")(function* (
  quoteId: string,
  current: Pick<JunctionOrder, "id" | "lab_test" | "expected_result_by_date" | "worst_case_result_by_date">,
  options: { readonly collectedAt?: string | undefined; readonly revision?: Revision; readonly now?: number } = {}
) {
  const { collectedAt, revision } = options
  const now = options.now ?? (yield* Clock.currentTimeMillis)

  const [quote, order] = yield* Effect.all([findQuote(quoteId), findOrder(quoteId)], { concurrency: "unbounded" })

  if (!quote || !order || order.status === "cancelled" || order.status === "failed") return []
  const { as_of: _, ...before } = order.tracking ?? { ...EMPTY, as_of: "" }
  const at = new Date(now).toISOString()
  const drawn = order.status === "drawn" || order.status === "resulted"

  const expected_on =
    revision?.expected_on ??
    (before.revised_at === undefined ? current.expected_result_by_date : null) ??
    before.expected_on

  const worst = current.worst_case_result_by_date ?? before.latest_on
  const latest_on = worst !== null && expected_on !== null && expected_on > worst ? expected_on : worst
  const moved = before.expected_on !== null && (expected_on !== before.expected_on || latest_on !== before.latest_on)
  const late = order.status !== "resulted" && latest_on !== null && dayOf(now) > latest_on

  const after: typeof before = {
    typical_days: current.lab_test.common_tat_days ?? before.typical_days,
    worst_days: current.lab_test.worst_case_tat_days ?? before.worst_days,
    collected_at: before.collected_at ?? (drawn ? (collectedAt ?? at) : null),
    expected_on,
    latest_on,
    first_expected_on: before.first_expected_on ?? expected_on,
    resulted: order.status === "drawn" ? yield* resultedTests(quote, current.id) : before.resulted,
    updates: moved
      ? [
          ...before.updates,
          {
            at,
            expected_on,
            latest_on,
            previous_expected_on: before.expected_on,
            previous_latest_on: before.latest_on,
            ...(revision ? { source: revision.source, reason: revision.reason } : {})
          }
        ]
      : before.updates,
    late_at: late ? (before.late_at ?? at) : null,
    ...(revision
      ? { revised_at: revision.at, test_expected_on: { ...before.test_expected_on, ...revision.tests } }
      : before.revised_at === undefined
        ? {}
        : { revised_at: before.revised_at, test_expected_on: before.test_expected_on ?? {} })
  }

  if (JSON.stringify(after) === JSON.stringify(before)) return []
  const stored = { ...after, as_of: at }
  // SAFETY: a placed order always has a view (cancelled and failed orders returned above).
  const tracking = view(quote, { ...order, tracking: stored }, yield* stepTimes(quoteId), now) as Tracking
  const becameLate = after.late_at !== null && before.late_at === null
  const events: Array<TrackingEvent> = []

  if (after.collected_at !== null && before.collected_at === null) {
    events.push({ type: "sample.collected", data: { collected_at: after.collected_at, tracking } })
  }

  if (moved) {
    events.push({
      type: "results.eta_changed",
      data: {
        previous: { expected_on: before.expected_on, latest_on: before.latest_on },
        ...(revision ? { source: revision.source, reason: revision.reason } : {}),
        tracking
      }
    })
  }

  if (after.resulted.length > before.resulted.length) events.push({ type: "results.partial", data: { tracking } })

  if (becameLate && latest_on !== null) {
    const days_late = Math.round((Date.parse(dayOf(now)) - Date.parse(latest_on)) / DAY)

    events.push({ type: "results.late", data: { days_late, tracking } })
  }

  yield* batch([updateOrder(quoteId, { tracking: stored }), ...events.map((event) => appendEvent(quoteId, event))])

  if (events.length > 0) yield* announce(quoteId)

  if (becameLate) {
    yield* raiseIncident(
      "results_overdue",
      quoteId,
      `No final results by ${latest_on}, the lab's worst-case date (Junction order ${current.id}). Ask Junction where they are.`
    )
    yield* emailDelay(quote, { late: true, drawn })
  } else if (moved && expected_on !== null && before.expected_on !== null && expected_on > before.expected_on) {
    yield* emailDelay(quote, { late: false, expected_on })
  }

  return events.map((event): TrackingEvent["type"] => event.type)
})

/**
 * Applies a snapshot of Junction's order tracking (the data of `labtest.order_tracking.updated`): its newest revision
 * sets the expected date with its source and reason, and each test's date. A snapshot no newer than the last one
 * applied changes nothing. Estimates are instants; they become calendar dates at the appointment's center.
 */
export const applyTrackingSnapshot = Effect.fn("tracking.applyTrackingSnapshot")(function* (
  quoteId: string,
  snapshot: OrderTracking,
  now?: number
) {
  const [quote, order] = yield* Effect.all([findQuote(quoteId), findOrder(quoteId)], { concurrency: "unbounded" })

  if (!quote || !order?.junction_order_id) return "no such order"
  const newest = snapshot.updates.toSorted((a, b) => a.created_at.localeCompare(b.created_at)).at(-1)

  if (!newest) return "no revision"
  const applied = order.tracking?.revised_at

  if (applied !== undefined && newest.created_at <= applied) return "older snapshot"
  const timeZone = order.appointment?.timezone ?? "UTC"
  const day = (iso: string | null | undefined) => (iso ? localDay(iso, timeZone) : null)
  const tests: Record<string, string> = {}
  const names = new Map(quote.markers.map((m) => [m[quote.lab]?.id, m.name]))

  for (const marker of snapshot.markers) {
    const name = names.get(marker.id) ?? marker.name
    const on = day(marker.expected_at?.current_estimate)

    if (on !== null) tests[name] = on
  }

  const current = yield* (yield* Junction).getOrder(order.junction_order_id)

  const events = yield* refreshTracking(quoteId, current, {
    ...(now === undefined ? {} : { now }),
    revision: {
      at: newest.created_at,
      expected_on: day(snapshot.expected_at.final_results?.current_estimate ?? newest.revised_estimate),
      source: newest.source,
      reason: newest.reason,
      tests
    }
  })

  return events.length > 0 ? events.join(", ") : "unchanged"
})
