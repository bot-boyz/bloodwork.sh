// What the free tools read from Junction (src/junction.ts): tests by name, each lab's code for them (`searchTests`), and
// patient service centers near a ZIP with their open times (`findSlots`, `openSites`). The MCP tools (src/mcp.ts) and
// the quote's page (src/session.ts) both use them.
import { Effect, Schema } from "effect"
import { Refusal, refusal } from "./errors.ts"
import { type Availability, Junction, JunctionError, type Lab, LABS, type Marker } from "./junction.ts"
import { When, when, zonedAt } from "./time.ts"

// ── refusals ──────────────────────────────────────────────────────────────────

export { ERROR_CODES, type ErrorCode, Next, Refusal, refusal, ToolError } from "./errors.ts"

/** A failed call's refusal: a refusal as it is, Junction down or unreachable `upstream_unavailable`, else `internal`. */
const refusalOf = (cause: unknown, nothingCharged: boolean) => {
  if (cause instanceof Refusal) return cause
  const charged = nothingCharged ? " Nothing was charged." : ""

  if (unavailable(cause)) {
    return refusal(
      "upstream_unavailable",
      `Junction, the lab network behind bloodwork.sh, isn't answering.${charged}`,
      {
        guidance: "The same call may go through in a minute or two."
      }
    )
  }

  return refusal("internal", `Something went wrong on bloodwork.sh's side.${charged}`, {
    guidance: "The same call may go through shortly; it's logged for us to fix."
  })
}

/** Whether `cause` is Junction failing (a 5xx) or unreachable. */
const unavailable = (cause: unknown) => cause instanceof JunctionError && (cause.status === 0 || cause.status >= 500)

/** What the log says of a failed call that isn't a refusal. */
const failedLine = (cause: unknown, what: string) =>
  unavailable(cause) ? `${what}: Junction failed` : `${what} failed`

/**
 * Whatever a tool call threw, as what the agent is told: a refusal as it is, Junction down or unreachable as
 * `upstream_unavailable`, anything else logged as `internal`. For callers not yet in Effect; `refusalFor` is its Effect.
 */
export const asRefusal = (cause: unknown, what: string, nothingCharged = false) => {
  if (!(cause instanceof Refusal)) console.error(failedLine(cause, what), cause)

  return refusalOf(cause, nothingCharged)
}

/** `asRefusal` as an Effect: the refusal for `cause`, logged unless it is one. */
export const refusalFor = (what: string, nothingCharged = false) =>
  Effect.fn("catalog.refusalFor")(function* (cause: unknown) {
    if (!(cause instanceof Refusal)) yield* Effect.logError(failedLine(cause, what), cause)

    return refusalOf(cause, nothingCharged)
  })

/**
 * Junction can't place client-billed orders in New York, New Jersey or Rhode Island
 * (https://support.junction.com/articles/2062260524-lab-testing-availability-in-ny-nj-and-ri), and its lab accounts'
 * billable states (`GET /v3/lab_test/lab_account`) leave out DC, so we sell in every other state. A ZIP's state is
 * read from its first three digits (USPS's prefixes for these states).
 */
const UNSERVED_ZIPS: ReadonlyArray<readonly [state: string, from: number, to: number]> = [
  ["NY", 5, 5],
  ["NY", 100, 149],
  ["NJ", 70, 89],
  ["RI", 28, 29],
  ["DC", 200, 200],
  ["DC", 202, 205],
  ["DC", 569, 569]
]

const UNSERVED_STATES = new Set(UNSERVED_ZIPS.map(([state]) => state))

export const UNSERVED = "New York, New Jersey or Rhode Island"

/** The state we can't order tests for that `state` (two letters) or `zip` is in, or undefined. */
export const unservedState = ({
  state,
  zip
}: {
  readonly state?: string | undefined
  readonly zip?: string | undefined
}) => {
  const given = state?.trim().toUpperCase()

  if (given !== undefined && UNSERVED_STATES.has(given)) return given
  const prefix = zip === undefined ? Number.NaN : Number(zip.slice(0, 3))

  return UNSERVED_ZIPS.find(([, from, to]) => prefix >= from && prefix <= to)?.[0]
}

/** The refusal for an address or a search in a state we can't order tests for. */
export const unservedRefusal = (state: string, what: string) =>
  refusal("unserved_state", `bloodwork.sh can't order tests in ${UNSERVED}, so it doesn't ${what} in ${state}.`, {
    guidance: "Every other US state is served; an address or ZIP in one of them goes through.",
    details: { state }
  })

export const LAB_NAMES: Record<Lab, string> = { quest: "Quest Diagnostics", labcorp: "Labcorp" }

// SAFETY: LABS's keys are exactly the `Lab` names.
export const LAB_IDS = Object.keys(LABS) as ReadonlyArray<Lab>

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export const money = (cents: number) => USD.format(cents / 100)

/**
 * A Junction call's failure as a refusal: its refusal (a 4xx) is the caller's to fix (`upstream_rejected`, Junction's
 * own words in `details`); Junction failing (a 5xx, or unreachable) is `upstream_unavailable`.
 */
export const rejection =
  (what: string) =>
  (error: JunctionError): Refusal =>
    error.status >= 400 && error.status < 500
      ? refusal("upstream_rejected", `${what}: Junction refused the request.`, {
          guidance: "details.upstream_message has Junction's reason; the request changed to suit it can go through.",
          details: { upstream_message: error.message }
        })
      : asRefusal(error, what)

/** One lab's code for a test, and Junction's id for it (an estimate's `marker_breakdown` is keyed by that id). */
export interface LabCode {
  readonly code: string
  readonly id: number
  readonly name: string
  /** The names of what the lab reports for it (one for a biomarker, several for a panel). */
  readonly results?: ReadonlyArray<string>
}

/** One result a lab reports for a test: its name, the lab's own result code, and LOINC's code and unit. */
export const Report = Schema.Struct({
  name: Schema.String,
  result_code: Schema.NullOr(Schema.String),
  loinc: Schema.NullOr(Schema.String),
  unit: Schema.NullOr(Schema.String)
})

export type Report = typeof Report.Type

/**
 * Junction's turnaround for a test, in calendar days from the draw: the median, typical (9 in 10) and worst (19 in 20)
 * over the last 90 days, and `recent`, the same over the last 7.
 */
export const Turnaround = Schema.Struct({
  median: Schema.NullOr(Schema.Finite),
  typical: Schema.NullOr(Schema.Finite),
  worst: Schema.NullOr(Schema.Finite),
  recent: Schema.Struct({
    median: Schema.NullOr(Schema.Finite),
    typical: Schema.NullOr(Schema.Finite),
    worst: Schema.NullOr(Schema.Finite)
  })
})

/** One lab's version of a test: its code, what it reports, Junction's turnaround in days, and what the lab asks. */
export interface LabOption extends LabCode {
  readonly reports: ReadonlyArray<Report>
  readonly turnaround_days: typeof Turnaround.Type
  readonly questions: ReadonlyArray<string>
}

/**
 * The questions a lab requires answered with an order of the marker (ask on order entry: a blood lead test's purpose,
 * a 24-hour urine's volume), by their text. Junction answers the fasting ones itself, from the order's fasting setting.
 * Our orders carry no answers, and Junction refuses an order that leaves one of these out, so quote refuses the test.
 */
export const requiredQuestions = (marker: Marker) =>
  (marker.aoe?.questions ?? []).filter((q) => q.required && !/fasting/i.test(q.value)).map((q) => cleanName(q.value))

/**
 * A test across the labs: each lab's versions of it, closest first. Usually one per lab; a lab's variants that report
 * the same LOINC codes (Quest's "Apolipoprotein B" and "Cardio IQ Apolipoprotein B") are listed side by side, so a
 * methodology choice stays visible.
 */
export interface Test {
  readonly name: string
  readonly type: string | null
  readonly quest?: ReadonlyArray<LabOption>
  readonly labcorp?: ReadonlyArray<LabOption>
}

/** The labs that have a version of the test. */
export const labsOf = (test: Test) => LAB_IDS.filter((lab) => (test[lab]?.length ?? 0) > 0)

/** The LOINC codes a version reports, sorted and deduplicated; undefined when it reports none, or one lacks a code. */
export const loincSet = (reports: ReadonlyArray<Report>) =>
  reports.length > 0 && reports.every((r) => r.loinc !== null)
    ? [...new Set(reports.map((r) => r.loinc))].toSorted().join(" ")
    : undefined

const optionOf = (marker: Marker, code: string): LabOption => ({
  code,
  id: marker.id,
  name: marker.name,
  questions: requiredQuestions(marker),
  reports: (marker.expected_results ?? []).map((r) => ({
    name: r.name,
    result_code: r.provider_id,
    loinc: r.loinc?.code ?? null,
    unit: r.loinc?.unit ?? null
  })),
  turnaround_days: {
    median: marker.p50_tat_days_past_90_days ?? null,
    typical: marker.common_tat_days,
    worst: marker.worst_case_tat_days,
    recent: {
      median: marker.p50_tat_days_past_7_days ?? null,
      typical: marker.p90_tat_days_past_7_days ?? null,
      worst: marker.p95_tat_days_past_7_days ?? null
    }
  }
})

/** A test's name with its whitespace collapsed. */
export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim()

/**
 * Junction's marker search already knows most abbreviations (ApoB, A1c, hs-CRP, Lp(a), E2, CPK, TPO), but misses a
 * short token split off ("apo b", "lp a", "igf 1", "dhea s"), clipped words ("vit d", "hgb a1c"), qualifiers that
 * aren't in a marker's name ("fasting insulin") and a few abbreviations of its own ("ft3", "hcy").
 */
const WORDS = new Map([
  ["vit", "vitamin"],
  ["hgb", "hemoglobin"],
  ["hb", "hemoglobin"],
  ["chol", "cholesterol"],
  ["ft3", "free t3"],
  ["ft4", "free t4"],
  ["hcy", "homocysteine"]
])

const QUALIFIERS = new Set(["fasting", "serum", "blood", "level", "levels", "test", "lab"])

/**
 * `name` as Junction's search matches it best: lowercased, words expanded, qualifiers dropped, and a split token
 * joined to the short word before it ("apo b" → "apob", "igf 1" → "igf1": a single letter or a number).
 */
export const normalizeQuery = (name: string) => {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9()]+/g, " ")
    .split(" ")
    .flatMap((word) => (QUALIFIERS.has(word) ? [] : (WORDS.get(word) ?? word).split(" ")))
    .filter((word) => word.length > 0)

  const joined: Array<string> = []

  for (const word of words) {
    const previous = joined.at(-1)

    if (previous !== undefined && previous.length <= 4 && /^([a-z]|\d+)$/.test(word))
      joined[joined.length - 1] = previous + word
    else joined.push(word)
  }

  return joined.join(" ")
}

type Group = { name: string; type: string | null } & { [L in Lab]?: Array<LabOption> }

/**
 * Orderable à-la-carte markers and panels matching `name`, single markers before panels, then in Junction's order
 * (closest first): the normalized query's matches, or the query's own as typed when normalizing found nothing.
 *
 * Tests are grouped across the labs by the LOINC codes they report: versions reporting exactly the same set are one
 * test, whatever each lab calls them, and a lab's several versions of it stay listed side by side. A version without a
 * full set of LOINC codes groups by its name instead. Then a test only one lab has joins the other lab's test of the
 * same name (a panel whose results differ by a code or two), and its `loinc_match` (src/search.ts) is false.
 */
export const searchTests = Effect.fn("catalog.searchTests")(function* (name: string) {
  const junction = yield* Junction
  const search = (query: string) => junction.searchMarkers({ name: query, labs: LAB_IDS, aLaCarte: true })
  const normalized = normalizeQuery(name) || name
  const first = yield* search(normalized)
  const page = first.markers.length === 0 && normalized !== name ? yield* search(name) : first
  const groups = new Map<string, Group>()

  for (const marker of page.markers) {
    const lab = LAB_IDS.find((l) => LABS[l] === marker.lab_id)

    if (!lab || !marker.provider_id || !marker.is_orderable) continue
    const option = optionOf(marker, marker.provider_id)
    const key = loincSet(option.reports) ?? `name:${cleanName(marker.name).toLowerCase()}`
    const group = groups.get(key) ?? { name: cleanName(marker.name), type: marker.type }
    const options = group[lab] ?? []

    group.type ??= marker.type

    if (!options.some((o) => o.code === option.code)) group[lab] = [...options, option]
    groups.set(key, group)
  }

  const names = (group: Group) =>
    new Set(labsOf(group).flatMap((l) => group[l]!.map((o) => cleanName(o.name).toLowerCase())))

  const tests: Array<Group> = []

  for (const group of groups.values()) {
    const [only, ...more] = labsOf(group)
    const own = names(group)
    const options = only && group[only]

    const partner =
      only && more.length === 0
        ? tests.find((t) => {
            const labs = labsOf(t)

            return labs.length === 1 && labs[0] !== only && [...names(t)].some((n) => own.has(n))
          })
        : undefined

    if (partner && only && options) partner[only] = options
    else tests.push(group)
  }

  const sorted: ReadonlyArray<Test> = tests.toSorted((a, b) => Number(a.type === "panel") - Number(b.type === "panel"))

  return sorted
})

/** The lab's marker with exactly this code and the questions the lab requires answered with it, or undefined. */
export const markerByCode = Effect.fn("catalog.markerByCode")(function* (lab: Lab, code: string) {
  const page = yield* (yield* Junction).searchMarkers({ name: code, labs: [lab], aLaCarte: true })
  const marker = page.markers.find((m) => m.provider_id === code && m.is_orderable)

  if (!marker) return undefined

  const found: { readonly marker: LabCode; readonly questions: ReadonlyArray<string> } = {
    marker: {
      code,
      id: marker.id,
      name: marker.name,
      results: (marker.expected_results ?? []).map((r) => r.name).filter((result) => !isComment(result))
    },
    questions: requiredQuestions(marker)
  }

  return found
})

/** A lab's comment line ("LDL Calc Comment:"), which isn't something it measures. */
const isComment = (result: string) => result.endsWith(":")

export const SiteAddress = Schema.Struct({
  line1: Schema.String,
  line2: Schema.NullOr(Schema.String),
  city: Schema.String,
  state: Schema.String,
  zip: Schema.String
})

export type SiteAddress = typeof SiteAddress.Type

/** An open time at a site: the four forms of its start, and the key quote's `slot` takes. */
export const OpenTime = Schema.Struct({
  booking_key: Schema.String.annotate({ description: "The time's key, for quote's `slot`." }),
  ...When.fields
})

export type OpenTime = typeof OpenTime.Type

/** A patient service center with its open times, soonest first. */
export interface Site {
  readonly lab: Lab
  readonly site_code: string
  readonly name: string
  readonly address: SiteAddress
  readonly distance_miles: number
  readonly timezone: string
  readonly lat: number
  readonly lng: number
  readonly times: ReadonlyArray<OpenTime>
}

/** A date format per time zone, each built once: a site's every open time is formatted. */
const zoned = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const formats = new Map<string, Intl.DateTimeFormat>()

  return (iso: string, timezone: string) => {
    let format = formats.get(timezone)

    if (!format) {
      format = new Intl.DateTimeFormat(locale, { ...options, timeZone: timezone })
      formats.set(timezone, format)
    }

    return format.format(new Date(iso))
  }
}

/** The day of `iso` in `timezone`, as YYYY-MM-DD. */
export const localDay = zoned("en-CA", { year: "numeric", month: "numeric", day: "numeric" })

/** The time of day of `iso` in `timezone`, e.g. "7:00 AM". */
export const localHour = zoned("en-US", { hour: "numeric", minute: "2-digit" })

/** Junction's availability (one entry per site and day) as sites, nearest first, each with its open times. */
export const sitesOf = (lab: Lab, availability: Availability): Array<Site> => {
  const sites = new Map<string, Site & { times: Array<OpenTime> }>()

  for (const day of availability.slots) {
    const { location } = day

    const site = sites.get(location.code) ?? {
      lab,
      site_code: location.code,
      name: location.name,
      address: {
        line1: location.address.first_line,
        line2: location.address.second_line,
        city: location.address.city,
        state: location.address.state,
        zip: location.address.zip_code
      },
      distance_miles: location.distance,
      timezone: location.iana_timezone,
      lat: location.location.lat,
      lng: location.location.lng,
      times: []
    }

    for (const slot of day.slots) {
      if (slot.num_appointments_available === 0) continue
      site.times.push({
        booking_key: slot.booking_key,
        ...when(zonedAt(slot.start, location.iana_timezone))
      })
    }

    sites.set(location.code, site)
  }

  return [...sites.values()]
    .map((site) => ({ ...site, times: site.times.toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start)) }))
    .filter((site) => site.times.length > 0)
    .toSorted((a, b) => a.distance_miles - b.distance_miles)
}

/** The sites' open times by how close each starts to `want` (epoch ms), closest first; ties keep the sites' order. */
export const nearestTimes = (sites: ReadonlyArray<Site>, want: number) =>
  sites
    .flatMap((site) => site.times.map((time) => ({ site, time, gap: Math.abs(Date.parse(time.start) - want) })))
    .toSorted((a, b) => a.gap - b.gap)

/** An open time a refusal offers instead (`details.open_times`), ready for quote's `slot`. */
export const OpenTimeOption = Schema.Struct({
  lab: Schema.Literals(LAB_IDS),
  site_code: Schema.String,
  site_name: Schema.String,
  ...OpenTime.fields
})

/**
 * The three open times nearest `want` (epoch ms), `site`'s own first: what a slot refusal offers. Each is ready for
 * quote's `slot`.
 */
export const openTimesNear = (sites: ReadonlyArray<Site>, want: number, site?: Site) =>
  [
    ...nearestTimes(site ? [site] : [], want).slice(0, 3),
    ...nearestTimes(
      sites.filter((s) => s !== site),
      want
    )
  ]
    .slice(0, 3)
    .map(({ site: s, time }): typeof OpenTimeOption.Type => ({
      lab: s.lab,
      site_code: s.site_code,
      site_name: s.name,
      ...time
    }))

/** A lab's sites near `zip` that Junction books, with open times; none when Junction can't book that lab there. */
export const openSites = Effect.fn("catalog.openSites")(function* (lab: Lab, zip: string, radiusMiles: number) {
  const junction = yield* Junction
  const area = yield* junction.areaInfo(zip, radiusMiles, [lab]).pipe(Effect.mapError(refuseZip))
  const centers = area.central_labs[lab]?.patient_service_centers

  if (!centers?.capabilities.includes("appointment_scheduling_via_junction") || centers.within_radius === 0) {
    const none: Array<Site> = []

    return none
  }

  return sitesOf(lab, yield* junction.pscAvailability(lab, zip, radiusMiles).pipe(Effect.mapError(refuseZip)))
})

const refuseZip = rejection("Junction can't search near that ZIP")

export interface SlotQuery {
  readonly zip: string
  readonly radiusMiles: number
  readonly labs: ReadonlyArray<Lab>
  /** Only this day's times (YYYY-MM-DD, in each site's time zone). */
  readonly date?: string | undefined
  /** At most this many times per site. */
  readonly perSite: number
}

const SlotSite = Schema.Struct({
  lab: Schema.Literals(LAB_IDS),
  site_code: Schema.String,
  name: Schema.String,
  address: SiteAddress,
  distance_miles: Schema.Finite,
  timezone: Schema.String,
  lat: Schema.Finite,
  lng: Schema.Finite,
  times: Schema.Array(OpenTime),
  more_times: Schema.Int
})

/** What find_slots answers. */
export const SlotsResult = Schema.Struct({
  zip: Schema.String,
  radius_miles: Schema.Int,
  labs: Schema.Array(
    Schema.Struct({ lab: Schema.Literals(LAB_IDS), lab_name: Schema.String, sites: Schema.Array(SlotSite) })
  )
})

/** What find_slots answers: per lab, the sites near the ZIP with their open times. */
export const findSlots = Effect.fn("catalog.findSlots")(function* (query: SlotQuery) {
  const state = unservedState({ zip: query.zip })

  if (state) return yield* unservedRefusal(state, `search near ${query.zip}`)

  const labs = yield* Effect.forEach(
    query.labs,
    (lab) =>
      Effect.map(openSites(lab, query.zip, query.radiusMiles), (sites) => ({
        lab,
        lab_name: LAB_NAMES[lab],
        sites: sites
          .map((site) => {
            const times = query.date
              ? site.times.filter((t) => localDay(t.start, site.timezone) === query.date)
              : site.times

            return {
              ...site,
              times: times.slice(0, query.perSite),
              more_times: Math.max(0, times.length - query.perSite)
            }
          })
          .filter((site) => site.times.length > 0)
      })),
    { concurrency: "unbounded" }
  )

  const result: typeof SlotsResult.Type = { zip: query.zip, radius_miles: query.radiusMiles, labs }

  return result
})
