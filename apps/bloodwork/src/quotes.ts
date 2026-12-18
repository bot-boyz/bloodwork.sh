// Quotes: a draft order the agent (`quote` over MCP, src/mcp.ts) and the patient (the quote's page, src/session.ts)
// edit together, in D1 (migrations/0001_quotes.sql). Every lab that runs all of a quote's tests is priced through
// Junction's estimate for the patient's state and checked for an open slot near the ZIP; the cheapest with a nearby slot
// is the default. Every change appends `quote.updated` to the quote's event log (`quote_events`; src/events.ts), consent
// `consent.given`. A quote holds 24 hours from its last price; its id is the only key to it.
import { Clock, Config, Effect, Option, Schema } from "effect"
import { SqlSchema } from "effect/sql"
import { quoteEvent } from "./analytics.ts"
import {
  cleanName,
  LAB_IDS,
  LAB_NAMES,
  type LabCode,
  markerByCode,
  money,
  type Next,
  openSites,
  openTimesNear,
  type Refusal,
  refusal,
  rejection,
  type Site,
  SiteAddress,
  unservedRefusal,
  unservedState
} from "./catalog.ts"
import { batch, Database, type Write } from "./database.ts"
import { sendConsentEmail } from "./email.ts"
import { emailHash } from "./emailHash.ts"
import { announce } from "./events.ts"
import { CONSENTS, Junction, type Lab } from "./junction.ts"
import { findOrder } from "./orderStore.ts"
import { cardLines, cardPrice, walletPrice } from "./prices.ts"
import { When, when, zonedAt } from "./time.ts"
import { signConsent } from "./token.ts"
import type { Tracking } from "./tracking.ts"

export const QUOTE_HOURS = 24

/** Junction's own radii (miles): its availability search takes only these. */
export const RADII = [10, 20, 25, 50, 100] as const

export type Radius = (typeof RADII)[number]

export const DEFAULT_RADIUS: Radius = 25

// ── prices ────────────────────────────────────────────────────────────────────

// `cardPrice` (Junction's estimate + 10% + $2) and `walletPrice` (3% less) live in src/prices.ts, which the test pages'
// snapshot is priced with too.
export { cardPrice, walletPrice }

// ── stored shapes ─────────────────────────────────────────────────────────────

const Address = Schema.Struct({
  line1: Schema.String,
  line2: Schema.optionalKey(Schema.String),
  city: Schema.String,
  state: Schema.String,
  zip: Schema.String
})

export type Address = typeof Address.Type

const Code = Schema.Struct({
  code: Schema.String,
  id: Schema.Int,
  name: Schema.String,
  results: Schema.optionalKey(Schema.Array(Schema.String))
})

const Marker = Schema.Struct({
  name: Schema.String,
  quest: Schema.optionalKey(Code),
  labcorp: Schema.optionalKey(Code)
})

export type Marker = typeof Marker.Type

const LabChoice = Schema.Literals(LAB_IDS)

/** One line of a lab's card price: a test's share, or a fee (the physician, the order, the draw). */
const PriceLine = Schema.Struct({
  test: Schema.optionalKey(Schema.String),
  fee: Schema.optionalKey(Schema.String),
  card_cents: Schema.Int
})

const LabPrice = Schema.Struct({
  estimate_cents: Schema.Int,
  card_cents: Schema.Int,
  wallet_cents: Schema.Int,
  nearby_slot: Schema.Boolean,
  /** The card price split over the tests and fees (`cardLines`); absent on quotes priced before it was kept. */
  lines: Schema.optionalKey(Schema.Array(PriceLine))
})

/** What each of Junction's fee components is, as the page and get_order name it. */
const FEES: Readonly<Record<string, string>> = {
  requisition_charge: "Physician order review",
  placed_order_charge: "Order processing",
  draw_charge: "Blood draw",
  critical_care_charge: "Critical result follow-up"
}

const Slot = Schema.Struct({
  lab: LabChoice,
  site_code: Schema.String,
  site_name: Schema.String,
  address: Schema.Struct({
    line1: Schema.String,
    line2: Schema.NullOr(Schema.String),
    city: Schema.String,
    state: Schema.String,
    zip: Schema.String
  }),
  booking_key: Schema.String,
  start: Schema.String,
  local: Schema.String,
  timezone: Schema.String
})

export type Slot = typeof Slot.Type

/** Why the quote's lab is the one chosen: asked for, a slot's, kept on a revision, or the cheapest. */
export const LAB_CHOICES = ["requested", "slot", "kept", "cheapest_with_nearby_time", "cheapest"] as const

export type LabChoice = (typeof LAB_CHOICES)[number]

/** A lab the tests can't be ordered at: one of them it doesn't run, or Junction has no price for. */
const NotOffered = Schema.Struct({
  lab: LabChoice,
  reason: Schema.Literals(["missing_tests", "unpriced"]),
  tests: Schema.Array(Schema.String)
})

type NotOffered = typeof NotOffered.Type

const Json = {
  address: Schema.fromJsonString(Address),
  markers: Schema.fromJsonString(Schema.Array(Marker)),
  labs: Schema.fromJsonString(Schema.Record(Schema.String, LabPrice)),
  slot: Schema.fromJsonString(Slot),
  consents: Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
  notOffered: Schema.fromJsonString(Schema.Array(NotOffered))
}

/** A row of `quotes`, its JSON columns decoded. */
const QuoteRow = Schema.Struct({
  id: Schema.String,
  first_name: Schema.String,
  last_name: Schema.String,
  dob: Schema.String,
  sex: Schema.Literals(["female", "male"]),
  email: Schema.String,
  phone: Schema.String,
  address: Schema.NullOr(Json.address),
  zip: Schema.String,
  radius_miles: Schema.Finite,
  priced_state: Schema.String,
  markers: Json.markers,
  labs: Json.labs,
  lab: LabChoice,
  lab_choice: Schema.Literals(LAB_CHOICES),
  not_offered: Json.notOffered,
  estimate_cents: Schema.Finite,
  card_cents: Schema.Finite,
  wallet_cents: Schema.Finite,
  slot: Schema.NullOr(Json.slot),
  email_verified_at: Schema.NullOr(Schema.String),
  consented_at: Schema.NullOr(Schema.String),
  consents: Schema.NullOr(Json.consents),
  /** SQLite's boolean, 1 or 0. */
  results_opt_in: Schema.NullOr(Schema.Finite),
  /** The patient's email hash (src/emailHash.ts), which the orders page finds their quotes by. */
  email_hash: Schema.NullOr(Schema.String),
  created_at: Schema.String,
  updated_at: Schema.String,
  expires_at: Schema.String,
  /** When retention deleted the patient's contact details (src/retention.ts), else null. */
  contact_deleted_at: Schema.NullOr(Schema.String)
})

/** A quote, its JSON columns decoded. */
export interface Quote extends Omit<typeof QuoteRow.Type, "results_opt_in"> {
  readonly results_opt_in: boolean | null
}

/** The quote in a decoded row. */
const toQuote = (row: typeof QuoteRow.Type): Quote => ({
  ...row,
  results_opt_in: row.results_opt_in === null ? null : row.results_opt_in === 1
})

/** A row this module wrote always decodes, so one that doesn't is a defect. */
const decoded = <A, E, R>(effect: Effect.Effect<A, E | Schema.SchemaError, R>) =>
  Effect.catchTag(effect, "SchemaError", (error) => Effect.die(error))

/** A quote's id, as a pattern's source. */
export const QUOTE_ID_SOURCE = "q_[0-9a-f]{32}"

export const QUOTE_ID = new RegExp(`^${QUOTE_ID_SOURCE}$`)

/** The quote, or undefined. */
export const findQuote = Effect.fn("quotes.findQuote")(function* (id: string) {
  if (!QUOTE_ID.test(id)) return undefined
  const sql = yield* Database

  const row = yield* SqlSchema.findOneOption({
    Request: Schema.String,
    Result: QuoteRow,
    execute: (quoteId) => sql`SELECT * FROM quotes WHERE id = ${quoteId}`
  })(id).pipe(decoded)

  return Option.getOrUndefined(Option.map(row, toQuote))
})

/** The quotes of the email whose hash is `hash` whose email was verified (its link opened), newest first. */
export const quotesByEmailHash = Effect.fn("quotes.quotesByEmailHash")(function* (hash: string) {
  const sql = yield* Database

  const rows = yield* SqlSchema.findAll({
    Request: Schema.String,
    Result: QuoteRow,
    execute: (key) =>
      sql`SELECT * FROM quotes WHERE email_hash = ${key} AND email_verified_at IS NOT NULL ORDER BY created_at DESC`
  })(hash).pipe(decoded)

  return rows.map(toQuote)
})

/** The quote, or a refusal: its id is all that names it. */
export const quoteById = Effect.fn("quotes.quoteById")(function* (id: string) {
  const quote = yield* findQuote(id)

  if (!quote) {
    return yield* refusal("quote_not_found", `There's no quote ${id}.`, {
      guidance: "A quote's id comes from quote; quote without quote_id makes a new one."
    })
  }

  return quote
})

export const isExpired = (quote: Quote) => Date.parse(quote.expires_at) < Date.now()

/** The quote's page. */
export const pageUrl = (quoteId: string) => Effect.map(Config.String("ORIGIN"), (origin) => `${origin}/q/${quoteId}`)

// ── what agents see ───────────────────────────────────────────────────────────

/** The chosen lab's code for each test. */
const codesOf = (markers: ReadonlyArray<Marker>, lab: Lab) => markers.flatMap((m) => m[lab]?.code ?? [])

/**
 * Junction asks for fasting by default on every à-la-carte order (docs: "Configuring Lab Orders", fasting
 * requirement), and our orders are à la carte, so every quote's draw is fasting.
 */
export const FASTING = true

export const QUOTE_STATUSES = ["awaiting_consent", "consented", "expired"] as const

export const statusOf = (quote: Quote): (typeof QUOTE_STATUSES)[number] => {
  if (isExpired(quote)) return "expired"

  return quote.consented_at ? "consented" : "awaiting_consent"
}

const Money = {
  card: Schema.String,
  card_cents: Schema.Int,
  wallet: Schema.String,
  wallet_cents: Schema.Int
}

/** What get_order and quote answer (get_order with the order), and what `quote.updated` carries. */
export const QuoteView = Schema.Struct({
  quote_id: Schema.String,
  status: Schema.Literals(QUOTE_STATUSES),
  page_url: Schema.String,
  expires_at: Schema.String,
  patient: Schema.Struct({
    name: Schema.String,
    email: Schema.String,
    state: Schema.NullOr(Schema.String),
    zip: Schema.String
  }),
  radius_miles: Schema.Int.annotate({ description: "How far from the ZIP the quote's centers are searched." }),
  pricing: Schema.Struct({
    state: Schema.String,
    state_source: Schema.Literals(["address", "nearest_center"]).annotate({
      description: "The patient's address, or the nearest center to the ZIP while there's no address."
    })
  }),
  tests: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      quest: Schema.NullOr(Schema.String),
      labcorp: Schema.NullOr(Schema.String),
      card_cents: Schema.NullOr(Schema.Int).annotate({
        description: "The test's share of the chosen lab's card price."
      }),
      results: Schema.Array(Schema.String).annotate({ description: "What the chosen lab reports for it." })
    })
  ),
  fees: Schema.Array(Schema.Struct({ name: Schema.String, card_cents: Schema.Int })).annotate({
    description: "The rest of the chosen lab's card price: the physician who signs the order, the order and the draw."
  }),
  lab: LabChoice,
  lab_name: Schema.String,
  lab_choice: Schema.Struct({ reason: Schema.Literals(LAB_CHOICES) }),
  price: Schema.Struct({ currency: Schema.Literal("USD"), ...Money }).annotate({
    description: "What each rail charges for the chosen lab."
  }),
  labs: Schema.Array(Schema.Struct({ lab: LabChoice, ...Money, nearby_slot: Schema.Boolean })),
  not_offered: Schema.Array(NotOffered),
  fasting: Schema.Boolean,
  slot: Schema.NullOr(
    Schema.Struct({
      lab: LabChoice,
      site_code: Schema.String,
      site_name: Schema.String,
      address: SiteAddress,
      booking_key: Schema.String,
      timezone: Schema.String,
      ...When.fields
    })
  ),
  consent: Schema.Struct({
    email_verified: Schema.Boolean,
    given: Schema.Boolean,
    consented_at: Schema.NullOr(Schema.String),
    results_opt_in: Schema.NullOr(Schema.Boolean)
  })
})

export type QuoteView = typeof QuoteView.Type

/**
 * What get_order and quote answer, and what `quote.updated` carries. Its pricing state is the address's whenever there
 * is an address (`price` reads it), and `labs` is every lab that runs all the tests, the chosen one included.
 */
export const quoteView = (quote: Quote) =>
  Effect.map(pageUrl(quote.id), (page_url): QuoteView => ({
    quote_id: quote.id,
    status: statusOf(quote),
    page_url,
    expires_at: quote.expires_at,
    patient: {
      name: `${quote.first_name} ${quote.last_name}`,
      email: quote.email,
      state: quote.address?.state ?? null,
      zip: quote.zip
    },
    radius_miles: quote.radius_miles,
    pricing: { state: quote.priced_state, state_source: quote.address ? "address" : "nearest_center" },
    tests: quote.markers.map((m) => ({
      name: m.name,
      quest: m.quest?.code ?? null,
      labcorp: m.labcorp?.code ?? null,
      card_cents: quote.labs[quote.lab]?.lines?.find((l) => l.test === m.name)?.card_cents ?? null,
      results: m[quote.lab]?.results ?? []
    })),
    fees: (quote.labs[quote.lab]?.lines ?? []).flatMap((l) =>
      l.fee ? [{ name: l.fee, card_cents: l.card_cents }] : []
    ),
    lab: quote.lab,
    lab_name: LAB_NAMES[quote.lab],
    lab_choice: { reason: quote.lab_choice },
    price: {
      currency: "USD",
      card: money(quote.card_cents),
      card_cents: quote.card_cents,
      wallet: money(quote.wallet_cents),
      wallet_cents: quote.wallet_cents
    },
    labs: LAB_IDS.flatMap((lab) => {
      const price = quote.labs[lab]

      return price
        ? [
            {
              lab,
              card: money(price.card_cents),
              card_cents: price.card_cents,
              wallet: money(price.wallet_cents),
              wallet_cents: price.wallet_cents,
              nearby_slot: price.nearby_slot
            }
          ]
        : []
    }),
    not_offered: quote.not_offered,
    fasting: FASTING,
    slot: quote.slot && {
      lab: quote.slot.lab,
      site_code: quote.slot.site_code,
      site_name: quote.slot.site_name,
      address: quote.slot.address,
      booking_key: quote.slot.booking_key,
      timezone: quote.slot.timezone,
      ...when(zonedAt(quote.slot.start, quote.slot.timezone))
    },
    consent: {
      email_verified: quote.email_verified_at !== null,
      given: quote.consented_at !== null,
      consented_at: quote.consented_at,
      results_opt_in: quote.results_opt_in
    }
  }))

// ── events ────────────────────────────────────────────────────────────────────

export type Editor = "agent" | "patient"

/**
 * Each event's data: the quote after a change and who made it, the consent given, the order's steps (the order
 * workflow's and the Worker's: placed at Junction, booked, moved, the appointment cancelled by the lab, cancelled), or results: final results in, and a
 * critical result's markers and flag (never a value).
 */
export type QuoteEvent =
  | { readonly type: "order.placed"; readonly data: { readonly junction_order_id: string } }
  | {
      readonly type: "appointment.booked" | "appointment.changed" | "appointment.cancelled"
      readonly data: { readonly appointment: unknown }
    }
  | { readonly type: "order.cancelled"; readonly data: { readonly refund: string } }
  | { readonly type: "results.ready"; readonly data: { readonly report_status: "final"; readonly reported_at: string } }
  | {
      readonly type: "results.critical"
      readonly data: {
        readonly markers: ReadonlyArray<{
          readonly name: string
          readonly loinc: string | null
          readonly interpretation: "critical"
        }>
      }
    }
  | { readonly type: "sample.collected"; readonly data: { readonly collected_at: string; readonly tracking: Tracking } }
  | {
      readonly type: "results.eta_changed"
      readonly data: {
        readonly previous: { readonly expected_on: string | null; readonly latest_on: string | null }
        readonly source?: string
        readonly reason?: string | null
        readonly tracking: Tracking
      }
    }
  | { readonly type: "results.partial"; readonly data: { readonly tracking: Tracking } }
  | { readonly type: "results.late"; readonly data: { readonly days_late: number; readonly tracking: Tracking } }
  | { readonly type: "quote.updated"; readonly data: { readonly by: Editor; readonly quote: QuoteView } }
  | {
      readonly type: "consent.given"
      readonly data: {
        readonly consented_at: string
        readonly consents: Readonly<Record<string, string>>
        readonly results_opt_in: boolean
      }
    }

/** Appends one event to the quote's log, numbered after its last. */
export const appendEvent =
  (quoteId: string, { type, data }: QuoteEvent): Write =>
  (sql) =>
    sql`INSERT INTO quote_events (quote_id, seq, type, data, created_at)
     SELECT ${quoteId}, COALESCE(MAX(seq), 0) + 1, ${type}, ${JSON.stringify(data)}, ${new Date().toISOString()} FROM quote_events WHERE quote_id = ${quoteId}`

/** Whether the quote's log has an event of `type` already (for the ones appended once). */
export const hasEvent = Effect.fn("quotes.hasEvent")(function* (quoteId: string, type: QuoteEvent["type"]) {
  const sql = yield* Database
  const rows = yield* sql`SELECT 1 FROM quote_events WHERE quote_id = ${quoteId} AND type = ${type}`

  return rows.length > 0
})

// ── pricing ───────────────────────────────────────────────────────────────────

interface Priced {
  readonly labs: Record<string, typeof LabPrice.Type>
  readonly sites: Partial<Record<Lab, Array<Site>>>
  readonly state: string
  readonly notOffered: ReadonlyArray<NotOffered>
}

const missing = (markers: ReadonlyArray<Marker>, lab: Lab) => markers.filter((m) => !m[lab]).map((m) => m.name)

/** One entry per test (`details.tests[i]` answers `tests[i]`): its first problem at a lab, or ok. */
const testProblems = (
  markers: ReadonlyArray<Marker>,
  unpriced: Partial<Record<Lab, ReadonlyArray<string>>>,
  state: string
) =>
  markers.map((m) => {
    for (const lab of LAB_IDS) {
      if (!m[lab]) {
        return { status: "not_at_lab", lab, reason: `The test has no ${LAB_NAMES[lab]} code.` }
      }
    }

    for (const lab of LAB_IDS) {
      if (unpriced[lab]?.includes(m.name)) {
        return { status: "unpriced", lab, reason: `Junction has no price for it at ${LAB_NAMES[lab]} in ${state}.` }
      }
    }

    return { status: "ok" }
  })

/** The lab's price for the tests in `state`, or the tests it has no price for. */
const priceAt = Effect.fn("quotes.priceAt")(function* (
  lab: Lab,
  markers: ReadonlyArray<Marker>,
  state: string,
  sites: Partial<Record<Lab, Array<Site>>>
) {
  const junction = yield* Junction

  const estimate = yield* junction
    .estimatePricing(codesOf(markers, lab), state)
    .pipe(Effect.mapError(rejection(`Junction can't price these tests at ${LAB_NAMES[lab]}`)))

  const set = estimate.data[0]

  if (!set) return yield* Effect.die(new Error(`Junction's estimate for ${lab} had no order set`))
  const total = set.aggregate_pricing.base_amount_minor
  const breakdown = set.components.find((c) => c.id === "lab_charge")?.marker_breakdown ?? {}

  if (total === undefined) {
    return {
      lab,
      unpriced: markers.filter((m) => breakdown[String(m[lab]?.id)]?.base_amount_minor === undefined).map((m) => m.name)
    }
  }

  const card = cardPrice(total)

  const parts = [
    ...markers.map((m) => ({ test: m.name, cents: breakdown[String(m[lab]?.id)]?.base_amount_minor ?? 0 })),
    ...set.components
      .filter((c) => c.id !== "lab_charge" && (c.pricing.base_amount_minor ?? 0) > 0)
      .map((c) => ({ fee: FEES[c.id] ?? c.id.replaceAll("_", " "), cents: c.pricing.base_amount_minor! }))
  ]

  const shares = cardLines(
    parts.map((p) => p.cents),
    total
  )

  return {
    lab,
    price: {
      estimate_cents: total,
      card_cents: card,
      wallet_cents: walletPrice(card),
      nearby_slot: (sites[lab]?.length ?? 0) > 0,
      lines: parts.map(({ cents: _, ...p }, i) => ({ ...p, card_cents: shares[i]! }))
    }
  }
})

/** Prices the tests at each lab that runs all of them, for `state` (else the nearest site's), with nearby sites. */
const price = Effect.fn("quotes.price")(function* (
  markers: ReadonlyArray<Marker>,
  zip: string,
  radius: number,
  state: string | undefined
) {
  const unserved = unservedState({ state, zip })

  if (unserved) return yield* unservedRefusal(unserved, "take orders for addresses")

  const offered = LAB_IDS.filter((lab) => missing(markers, lab).length === 0)

  const notOffered: Array<NotOffered> = LAB_IDS.flatMap((lab) => {
    const tests = missing(markers, lab)

    return tests.length > 0 ? [{ lab, reason: "missing_tests" as const, tests }] : []
  })

  if (offered.length === 0) {
    return yield* refusal("no_single_lab", "No one lab runs all of these tests.", {
      guidance:
        "details.tests marks each test a lab has no code for; dropping one, or another lab's code for it from search_tests, lets one lab run them all.",
      details: { tests: testProblems(markers, {}, state ?? "") }
    })
  }

  const sites: Partial<Record<Lab, Array<Site>>> = Object.fromEntries(
    yield* Effect.forEach(offered, (lab) => Effect.map(openSites(lab, zip, radius), (s) => [lab, s]), {
      concurrency: "unbounded"
    })
  )

  const nearest = offered.flatMap((lab) => sites[lab] ?? []).toSorted((a, b) => a.distance_miles - b.distance_miles)[0]
  const pricedState = state ?? nearest?.address.state

  if (!pricedState) {
    const wider = RADII.filter((r) => r >= 50 && r > radius)

    return yield* refusal(
      "no_centers_nearby",
      `There's no patient service center bloodwork.sh can book within ${radius} miles of ${zip}.`,
      {
        guidance: `${wider.length > 0 ? `radius_miles ${wider.join(" or ")} searches wider; ` : ""}the patient's address prices for its state.`,
        details: { zip, radius_miles: radius, wider }
      }
    )
  }

  const prices = yield* Effect.forEach(offered, (lab) => priceAt(lab, markers, pricedState, sites), {
    concurrency: "unbounded"
  })

  const labs: Record<string, typeof LabPrice.Type> = {}
  const unpriced: Partial<Record<Lab, ReadonlyArray<string>>> = {}

  for (const priced of prices) {
    if (priced.price) labs[priced.lab] = priced.price
    else unpriced[priced.lab] = priced.unpriced
  }

  for (const lab of offered) {
    if (!labs[lab]) notOffered.push({ lab, reason: "unpriced", tests: unpriced[lab] ?? [] })
  }

  if (Object.keys(labs).length === 0) {
    return yield* refusal("unpriced", `Junction has no price for these tests together in ${pricedState}.`, {
      guidance:
        "details.tests marks each test without a price; dropping those, or another lab's code for them, prices the rest.",
      details: { tests: testProblems(markers, unpriced, pricedState) }
    })
  }

  return { labs, sites, state: pricedState, notOffered } satisfies Priced
})

/** The requested lab, else the cheapest with a nearby slot, else the cheapest; and why. */
const choose = Effect.fn("quotes.choose")(function* (
  priced: Priced,
  requested: Lab | undefined
): Effect.fn.Return<{ readonly lab: Lab; readonly reason: LabChoice }, Refusal> {
  const { labs } = priced

  if (requested) {
    if (!labs[requested]) {
      const gap = priced.notOffered.find((n) => n.lab === requested)

      return yield* refusal(
        "lab_not_offered",
        `${LAB_NAMES[requested]} can't take this order: ${gap?.reason === "unpriced" ? "Junction has no price there for" : "it doesn't run"} ${gap?.tests.join(", ") ?? "every test"}.`,
        {
          guidance:
            "Without lab, the quote goes to a lab that runs every test; labs and not_offered on the quote show each lab.",
          details: { lab: requested, missing: gap?.tests ?? [] }
        }
      )
    }

    return { lab: requested, reason: "requested" }
  }

  const byPrice = LAB_IDS.filter((lab) => labs[lab]).toSorted((a, b) => labs[a]!.card_cents - labs[b]!.card_cents)
  const nearby = byPrice.find((lab) => labs[lab]!.nearby_slot)

  return nearby ? { lab: nearby, reason: "cheapest_with_nearby_time" } : { lab: byPrice[0]!, reason: "cheapest" }
})

export interface SlotChoice {
  readonly lab: Lab
  readonly site_code: string
  readonly booking_key: string
}

/** A slot refusal's `next`: on a quote that exists, setting the nearest open time. */
const slotNext = (quoteId: string | undefined, open: ReturnType<typeof openTimesNear>): ReadonlyArray<Next> => {
  const nearest = open[0]

  return quoteId && nearest
    ? [
        {
          tool: "quote",
          args: {
            quote_id: quoteId,
            slot: { lab: nearest.lab, site_code: nearest.site_code, booking_key: nearest.booking_key }
          },
          why: "sets the nearest open time"
        }
      ]
    : []
}

/** The chosen slot as stored, from the lab's open sites, or a refusal offering the nearest open times. */
const slotFrom = Effect.fn("quotes.slotFrom")(function* (choice: SlotChoice, sites: ReadonlyArray<Site>, draft: Draft) {
  const site = sites.find((s) => s.site_code === choice.site_code)
  const time = site?.times.find((t) => t.booking_key === choice.booking_key)

  if (!site || !time) {
    const open = openTimesNear(sites, yield* Clock.currentTimeMillis, site)

    return yield* refusal(
      "slot_unavailable",
      site
        ? `That time isn't open any more at ${site.name}, ${site.address.line1}.`
        : `${LAB_NAMES[choice.lab]} site ${choice.site_code} has no open times within ${draft.radius} miles of ${draft.zip}.`,
      {
        guidance: open.length
          ? "details.open_times has the nearest open times; any of them as slot sets it."
          : `${LAB_NAMES[choice.lab]} has no open times within ${draft.radius} miles; a wider radius_miles searches further.`,
        details: { open_times: open },
        next: slotNext(draft.quoteId, open)
      }
    )
  }

  return {
    lab: choice.lab,
    site_code: site.site_code,
    site_name: site.name,
    address: site.address,
    booking_key: time.booking_key,
    start: time.start,
    local: time.local,
    timezone: site.timezone
  } satisfies Slot
})

// ── the quote ─────────────────────────────────────────────────────────────────

export interface PatientArgs {
  readonly first_name: string
  readonly last_name: string
  readonly dob: string
  readonly sex: "female" | "male"
  readonly email: string
  readonly phone: string
  readonly address?:
    | {
        readonly line1: string
        readonly line2?: string | undefined
        readonly city: string
        readonly state: string
        readonly zip: string
      }
    | undefined
}

export interface TestArgs {
  readonly quest?: string | undefined
  readonly labcorp?: string | undefined
}

export interface QuoteArgs {
  readonly quote_id?: string | undefined
  readonly patient?: PatientArgs | undefined
  readonly zip?: string | undefined
  readonly radius_miles?: Radius | undefined
  readonly tests?: ReadonlyArray<TestArgs> | undefined
  readonly lab?: Lab | undefined
  readonly slot?: SlotChoice | undefined
}

/** Age in whole years on `today` (both YYYY-MM-DD). */
const age = (dob: string, today: string) => {
  const [y, m, d] = dob.split("-").map(Number)
  const [ty, tm, td] = today.split("-").map(Number)

  return ty! - y! - (tm! < m! || (tm === m && td! < d!) ? 1 : 0)
}

const checkPatient = Effect.fn("quotes.checkPatient")(function* (patient: PatientArgs) {
  const now = new Date(yield* Clock.currentTimeMillis)
  const born = new Date(`${patient.dob}T00:00:00Z`)

  if (Number.isNaN(born.getTime()) || born.toISOString().slice(0, 10) !== patient.dob || born > now) {
    return yield* refusal("invalid_dob", `${patient.dob} isn't a date of birth.`, {
      guidance: "dob takes a past date as YYYY-MM-DD."
    })
  }

  if (age(patient.dob, now.toISOString().slice(0, 10)) < 18) {
    return yield* refusal("patient_underage", "bloodwork.sh orders tests for adults: the patient is under 18.", {
      guidance: "A patient 18 or older can be quoted."
    })
  }
})

/** One requested test at its labs: its marker, or why it can't be ordered. */
const resolveTest = Effect.fn("quotes.resolveTest")(function* (test: TestArgs) {
  const codes: Partial<Record<Lab, LabCode>> = {}

  for (const lab of LAB_IDS) {
    const code = test[lab]

    if (code === undefined) continue
    const found = yield* markerByCode(lab, code)

    if (!found) {
      return {
        status: "unknown_code",
        lab,
        reason: `${LAB_NAMES[lab]} has no orderable à-la-carte test with code ${code}.`
      } as const
    }

    if (found.questions.length > 0) {
      return {
        status: "needs_answers",
        lab,
        reason: `${LAB_NAMES[lab]} requires answers with an order of ${cleanName(found.marker.name)} (${found.questions.join("; ")}), and bloodwork.sh orders carry none.`
      } as const
    }

    codes[lab] = found.marker
  }

  const name = codes.quest?.name ?? codes.labcorp?.name

  if (!name) return { status: "unknown_code", reason: "The test has neither a quest nor a labcorp code." } as const

  return { status: "ok", marker: { name: cleanName(name), ...codes } } as const
})

/**
 * Each requested test's codes resolved at their labs. A code that names no orderable test, a test with no code, or a
 * test whose lab requires answers with the order (which our orders don't carry) is refused, with every test's state in
 * `details.tests` (aligned with `tests`).
 */
const resolveTests = Effect.fn("quotes.resolveTests")(function* (tests: ReadonlyArray<TestArgs>) {
  const resolved = yield* Effect.forEach(tests, resolveTest, { concurrency: "unbounded" })
  const markers: Array<Marker> = resolved.flatMap((r) => (r.status === "ok" ? [r.marker] : []))

  if (markers.length === resolved.length) return markers

  const details = { tests: resolved.map((r) => (r.status === "ok" ? { status: "ok" } : r)) }

  if (resolved.some((r) => r.status === "unknown_code")) {
    return yield* refusal("unknown_test_code", "Some of these test codes name no orderable test.", {
      guidance: "details.tests marks each test's problem; search_tests answers each lab's codes for a test by name.",
      details
    })
  }

  return yield* refusal("test_needs_answers", "Some of these tests can't be ordered through bloodwork.sh.", {
    guidance:
      "details.tests marks each test whose lab requires answers with the order; the other lab's code for it (search_tests shows which versions have required_questions), or the quote without it, goes through.",
    details
  })
})

const newId = () =>
  `q_${Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("")}`

interface Draft {
  /** The quote being revised, if it exists. */
  readonly quoteId?: string | undefined
  readonly markers: ReadonlyArray<Marker>
  readonly zip: string
  readonly radius: number
  readonly address: Address | null
  /** The lab asked for: it must run every test. */
  readonly lab?: Lab | undefined
  /** The lab to keep while it still runs every test (a revision keeps the quote's lab). */
  readonly prefer?: Lab | undefined
  /** A new choice of slot, checked against open times. */
  readonly choice?: SlotChoice | undefined
  /** The stored slot, kept while its lab is chosen and no new one is. */
  readonly kept?: Slot | null | undefined
}

/** Prices a draft and settles its lab (and why) and slot: the quote's priced columns. */
const settle = Effect.fn("quotes.settle")(function* (draft: Draft) {
  const { choice, kept } = draft
  const priced = yield* price(draft.markers, draft.zip, draft.radius, draft.address?.state)

  if (draft.lab && choice && choice.lab !== draft.lab) {
    const open = openTimesNear(priced.sites[draft.lab] ?? [], yield* Clock.currentTimeMillis)

    return yield* refusal(
      "slot_lab_mismatch",
      `The slot is at ${LAB_NAMES[choice.lab]}, and lab asks for ${LAB_NAMES[draft.lab]}.`,
      {
        guidance: `details.open_times has ${LAB_NAMES[draft.lab]}'s soonest open times; a slot at that lab, or no lab, settles it.`,
        details: { open_times: open },
        next: slotNext(draft.quoteId, open)
      }
    )
  }

  const asked = choice?.lab ?? draft.lab

  const { lab, reason } =
    asked || !draft.prefer || !priced.labs[draft.prefer]
      ? yield* choose(priced, asked)
      : { lab: draft.prefer, reason: "kept" as const }

  const { estimate_cents, card_cents, wallet_cents } = priced.labs[lab]!
  let slot: Slot | null = null

  if (choice) slot = yield* slotFrom(choice, priced.sites[lab] ?? [], draft)
  else if (kept?.lab === lab) slot = kept

  return {
    priced_state: priced.state,
    labs: priced.labs,
    lab,
    lab_choice: draft.lab ? "requested" : choice ? "slot" : reason,
    not_offered: priced.notOffered,
    estimate_cents,
    card_cents,
    wallet_cents,
    slot
  } satisfies Partial<Quote>
})

const expiry = (now: number) => new Date(now + QUOTE_HOURS * 60 * 60_000).toISOString()

/** `quote`: a new quote (patient + tests), or a revision of one (`quote_id`: tests, ZIP, radius, lab, slot). */
export const quote = Effect.fn("quotes.quote")(function* (args: QuoteArgs) {
  if (args.quote_id) return yield* revise(args.quote_id, args)

  const { patient, tests } = args

  if (!patient || !tests || tests.length === 0) {
    return yield* refusal("invalid_arguments", "A new quote takes patient and tests.", {
      guidance: "quote_id revises an existing quote instead.",
      details: {
        issues: [
          ...(patient ? [] : [{ path: ["patient"], message: "Missing key" }]),
          ...(tests?.length ? [] : [{ path: ["tests"], message: "Missing key" }])
        ]
      }
    })
  }

  yield* checkPatient(patient)
  const zip = patient.address?.zip.slice(0, 5) ?? args.zip

  if (!zip) {
    return yield* refusal("invalid_arguments", "A new quote takes the patient's address or a zip.", {
      guidance: "zip is where patient service centers are searched; the patient adds the address on consent.",
      details: { issues: [{ path: ["zip"], message: "Missing key" }] }
    })
  }

  const address: Address | null = patient.address
    ? {
        line1: patient.address.line1,
        ...(patient.address.line2 ? { line2: patient.address.line2 } : {}),
        city: patient.address.city,
        state: patient.address.state,
        zip: patient.address.zip
      }
    : null

  const markers = yield* resolveTests(tests)
  const radius = args.radius_miles ?? DEFAULT_RADIUS
  const settled = yield* settle({ markers, zip, radius, address, lab: args.lab, choice: args.slot })

  const id = newId()
  const now = yield* Clock.currentTimeMillis
  const created = new Date(now).toISOString()

  const row: Quote = {
    id,
    first_name: patient.first_name,
    last_name: patient.last_name,
    dob: patient.dob,
    sex: patient.sex,
    email: patient.email,
    phone: patient.phone,
    address,
    zip,
    radius_miles: radius,
    markers,
    ...settled,
    email_verified_at: null,
    consented_at: null,
    consents: null,
    results_opt_in: null,
    email_hash: yield* emailHash(patient.email),
    created_at: created,
    updated_at: created,
    expires_at: expiry(now),
    contact_deleted_at: null
  }

  const view = yield* quoteView(row)

  yield* batch([
    (sql) =>
      sql`INSERT INTO quotes (id, first_name, last_name, dob, sex, email, phone, address, zip, radius_miles, priced_state,
         markers, labs, lab, lab_choice, not_offered, estimate_cents, card_cents, wallet_cents, slot, email_hash,
         created_at, updated_at, expires_at)
       VALUES (${id}, ${row.first_name}, ${row.last_name}, ${row.dob}, ${row.sex}, ${row.email}, ${row.phone}, ${address && JSON.stringify(address)}, ${zip}, ${radius}, ${row.priced_state}, ${JSON.stringify(markers)}, ${JSON.stringify(row.labs)}, ${row.lab}, ${row.lab_choice}, ${JSON.stringify(row.not_offered)}, ${row.estimate_cents}, ${row.card_cents}, ${row.wallet_cents}, ${row.slot && JSON.stringify(row.slot)}, ${row.email_hash}, ${created}, ${created}, ${row.expires_at})`,
    appendEvent(id, { type: "quote.updated", data: { by: "agent", quote: view } })
  ])
  yield* announce(id)
  yield* quoteEvent(id, "quote_created")

  return { ...view, consent_email: yield* emailConsent(id, row) }
})

/**
 * Emails the patient the consent link (`before`: the consented quote a revision priced higher); answers what the agent
 * is told. The quote stands without the email: handoff's page still works, and only consent needs the link.
 */
const emailConsent = Effect.fn("quotes.emailConsent")(function* (
  id: string,
  row: Parameters<typeof sendConsentEmail>[0] & { readonly email: string },
  before?: Quote
) {
  const link = `${yield* pageUrl(id)}?t=${yield* signConsent(id, row.email)}`

  const sent = yield* sendConsentEmail(row, link, before).pipe(
    Effect.as(true),
    Effect.catch((error) => Effect.as(Effect.logError(`quote ${id}: the consent email wasn't sent`, error), false))
  )

  return sent
    ? `Sent to ${row.email}. Its link verifies the address and takes the patient's consent.`
    : "Not sent (our email failed). Give the patient the page_url; consent still needs the emailed link, so quote again later."
})

/** Stores a quote's new state, re-priced, and appends `quote.updated` (after `extra`, in the same batch). */
const save = Effect.fn("quotes.save")(function* (quote: Quote, by: Editor, extra: ReadonlyArray<Write> = []) {
  yield* batch([
    (sql) =>
      sql`UPDATE quotes SET address = ${quote.address && JSON.stringify(quote.address)}, zip = ${quote.zip}, radius_miles = ${quote.radius_miles}, priced_state = ${quote.priced_state}, markers = ${JSON.stringify(quote.markers)}, labs = ${JSON.stringify(quote.labs)}, lab = ${quote.lab},
         lab_choice = ${quote.lab_choice}, not_offered = ${JSON.stringify(quote.not_offered)}, estimate_cents = ${quote.estimate_cents}, card_cents = ${quote.card_cents}, wallet_cents = ${quote.wallet_cents}, slot = ${quote.slot && JSON.stringify(quote.slot)},
         email_verified_at = ${quote.email_verified_at}, consented_at = ${quote.consented_at}, consents = ${quote.consents && JSON.stringify(quote.consents)}, results_opt_in = ${quote.results_opt_in === null ? null : Number(quote.results_opt_in)}, email_hash = ${quote.email_hash}, updated_at = ${quote.updated_at},
         expires_at = ${quote.expires_at}
       WHERE id = ${quote.id}`,
    ...extra,
    appendEvent(quote.id, { type: "quote.updated", data: { by, quote: yield* quoteView(quote) } })
  ])
  yield* announce(quote.id)

  return quote
})

/** The quote, while it can still change: not ordered, not expired. */
const open = Effect.fn("quotes.open")(function* (quoteId: string) {
  const [current, order] = yield* Effect.all([quoteById(quoteId), findOrder(quoteId)], { concurrency: "unbounded" })

  if (order) {
    return yield* refusal("quote_ordered", "This quote is ordered, so it can't change.", {
      guidance: "reschedule moves the booked time; cancel_order cancels before the draw.",
      details: { status: order.status }
    })
  }

  if (Date.parse(current.expires_at) < (yield* Clock.currentTimeMillis)) {
    return yield* refusal("quote_expired", `This quote expired at ${current.expires_at}.`, {
      guidance: "quote with the same patient and tests makes a new one.",
      details: { expires_at: current.expires_at }
    })
  }

  return current
})

/** Re-prices `current` with the changes, refreshing its expiry; `withdrawConsent` says whether consent no longer holds. */
const reprice = Effect.fn("quotes.reprice")(function* (
  current: Quote,
  changes: { readonly [K in "markers" | "zip" | "radius" | "address" | "lab" | "choice"]?: Draft[K] | undefined },
  by: Editor,
  withdrawConsent: (next: Quote) => boolean = () => false
) {
  const draft: Draft = {
    quoteId: current.id,
    markers: changes.markers ?? current.markers,
    zip: changes.zip ?? current.zip,
    radius: changes.radius ?? current.radius_miles,
    address: changes.address ?? current.address,
    lab: changes.lab,
    prefer: current.lab,
    choice: changes.choice,
    kept: current.slot
  }

  const settled = yield* settle(draft)
  const now = yield* Clock.currentTimeMillis

  const next: Quote = {
    ...current,
    address: draft.address,
    zip: draft.zip,
    radius_miles: draft.radius,
    markers: draft.markers,
    ...settled,
    updated_at: new Date(now).toISOString(),
    expires_at: expiry(now)
  }

  return yield* save(withdrawConsent(next) ? { ...next, consented_at: null, consents: null } : next, by)
})

/**
 * An agent's revision of the quote. The patient consented to a price, so a change that raises it withdraws consent and
 * emails them again.
 */
const revise = Effect.fn("quotes.revise")(function* (quoteId: string, args: QuoteArgs) {
  if (args.patient) {
    return yield* refusal("patient_immutable", "A quote's patient can't change.", {
      guidance: "quote without quote_id makes a new quote for someone else."
    })
  }

  const current = yield* open(quoteId)
  const markers = args.tests ? yield* resolveTests(args.tests) : undefined

  const updated = yield* reprice(
    current,
    { markers, zip: args.zip, radius: args.radius_miles, choice: args.slot, lab: args.lab },
    "agent",
    (next) => current.consented_at !== null && next.card_cents > current.card_cents
  )

  if (current.consented_at === null || updated.consented_at !== null) return yield* quoteView(updated)

  return { ...(yield* quoteView(updated)), consent_email: yield* emailConsent(updated.id, updated, current) }
})

// ── edits from the page ───────────────────────────────────────────────────────

export const switchLab = Effect.fn("quotes.switchLab")(function* (quoteId: string, lab: Lab) {
  return yield* reprice(yield* open(quoteId), { lab }, "patient")
})

export const pickSlot = Effect.fn("quotes.pickSlot")(function* (quoteId: string, choice: SlotChoice) {
  return yield* reprice(yield* open(quoteId), { choice }, "patient")
})

export const removeTest = Effect.fn("quotes.removeTest")(function* (quoteId: string, name: string) {
  const current = yield* open(quoteId)
  const markers = current.markers.filter((m) => m.name !== name)

  if (markers.length === 0) {
    return yield* refusal("invalid_arguments", "A quote needs at least one test. Add another before removing this one.")
  }

  return yield* reprice(current, { markers }, "patient")
})

/** The emailed link was opened: the patient's email is verified. */
export const verifyEmail = Effect.fn("quotes.verifyEmail")(function* (quote: Quote) {
  if (quote.email_verified_at) return quote
  const now = new Date(yield* Clock.currentTimeMillis).toISOString()

  return yield* save({ ...quote, email_verified_at: now, updated_at: now }, "patient")
})

/**
 * Whether "Let my agent see my results" starts ticked: yes, except in Washington (the My Health My Data Act wants an
 * affirmative opt-in). The address decides; without one, Cloudflare's region for the page's request does.
 */
export const resultsDefault = (quote: Quote, regionCode: string | undefined) =>
  (quote.address?.state ?? regionCode) !== "WA"

/**
 * The patient's choice whether their agent may read their results, changed after consent (the orders page,
 * src/ordersPage.ts); it works on an ordered quote too. Appends `quote.updated`.
 */
export const setResultsSharing = Effect.fn("quotes.setResultsSharing")(function* (quote: Quote, share: boolean) {
  if (!quote.consented_at || quote.results_opt_in === share) return quote
  const now = new Date(yield* Clock.currentTimeMillis).toISOString()

  return yield* save({ ...quote, results_opt_in: share, updated_at: now }, "patient")
})

/**
 * Records the patient's consent (each consent at the same time) and the results choice. An address fills a gap, and
 * since the estimate is by state, a new address is priced again first.
 */
export const giveConsent = Effect.fn("quotes.giveConsent")(function* (
  quoteId: string,
  resultsOptIn: boolean,
  address: Address | undefined
) {
  const opened = yield* open(quoteId)

  if (opened.consented_at) return opened

  if (!opened.address && !address) {
    return yield* refusal("invalid_arguments", "Your address is needed for the lab order.")
  }

  const current = opened.address || !address ? opened : yield* reprice(opened, { address }, "patient")
  const now = new Date(yield* Clock.currentTimeMillis).toISOString()
  const consents = Object.fromEntries(CONSENTS.map((consent) => [consent, now]))

  const given: Quote = {
    ...current,
    email_verified_at: current.email_verified_at ?? now,
    consented_at: now,
    consents,
    results_opt_in: resultsOptIn,
    updated_at: now
  }

  const consented = yield* save(given, "patient", [
    appendEvent(current.id, {
      type: "consent.given",
      data: { consented_at: now, consents, results_opt_in: resultsOptIn }
    })
  ])

  yield* quoteEvent(current.id, "consent_given")

  return consented
})
