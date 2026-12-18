// Times over MCP: every moment a tool answers (an open draw time, a booked appointment) is one Effect `DateTime.Zoned`
// in the site's own zone, rendered four ways by `when`, and declared in output schemas as `When`. An agent can compare
// the ISO forms and quote the readable ones without converting zones itself.
import { DateTime, Option, Schema } from "effect"

export const When = Schema.Struct({
  start: Schema.String.annotate({ description: "ISO 8601 in UTC, e.g. 2026-11-16T15:00:00.000Z." }),
  start_local: Schema.String.annotate({
    description: "ISO 8601 in the site's own time zone, with its offset, e.g. 2026-11-16T07:00:00.000-08:00."
  }),
  utc: Schema.String.annotate({ description: "Readable, in UTC, e.g. Mon, Nov 16, 2026, 3:00 PM UTC." }),
  local: Schema.String.annotate({
    description: "Readable, in the site's own time zone, e.g. Mon, Nov 16, 2026, 7:00 AM PST."
  })
})

export type When = typeof When.Type

/** One readable format (Intl's, en-US) per time zone, built once. */
const readable = new Map<string, Intl.DateTimeFormat>()

const readableIn = (timeZone: string) => {
  let format = readable.get(timeZone)

  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
      timeZone
    })
    readable.set(timeZone, format)
  }

  return format
}

/** `at` four ways: ISO 8601 in UTC and with its zone's offset, and readable in UTC and in its zone. */
export const when = (at: DateTime.Zoned): When => ({
  start: DateTime.formatIso(at),
  start_local: DateTime.formatIsoOffset(at),
  utc: DateTime.formatIntl(at, readableIn("UTC")),
  local: DateTime.formatIntl(at, readableIn(DateTime.zoneToString(at.zone)))
})

/** An instant (ISO 8601, e.g. Junction's UTC times) at a site in the IANA zone `timeZone`. */
export const zonedAt = (iso: string, timeZone: string): DateTime.Zoned =>
  Option.getOrThrowWith(
    DateTime.makeZoned(iso, { timeZone }),
    () => new Error(`not a time (${iso}) in a time zone (${timeZone})`)
  )

/** An instant readable in a site's zone, e.g. "Mon, Nov 16, 2026, 7:00 AM PST": `when`'s `local`, for email and pages. */
export const localTime = (iso: string, timeZone: string) =>
  DateTime.formatIntl(zonedAt(iso, timeZone), readableIn(timeZone))
