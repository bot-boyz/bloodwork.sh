// search_tests (src/mcp.ts): every test the agent names, by name or lab code, in one call, each match priced on its
// own for the patient's state, plus each lab's per-order fees, which an order pays once however many tests it has; and
// each lab's nearest and soonest draw near the ZIP. Junction's estimate itemises exactly that (`lab_charge` per marker,
// then the requisition, order and draw charges), so one estimate per lab prices the whole search. A price check needs
// no patient: nothing is stored and no one is emailed; quote is where a patient commits and consents. `results[i]`
// answers `tests[i]` (a repeated query is searched once and echoed), with its status; each match lists every lab's
// versions with the LOINC-coded results they report, so an agent can match an earlier report by its codes.
import { Effect, Schema } from "effect"
import {
  cleanName,
  LAB_IDS,
  LAB_NAMES,
  labsOf,
  loincSet,
  money,
  normalizeQuery,
  openSites,
  type OpenTime,
  refusal,
  rejection,
  Report,
  searchTests,
  type Site,
  SiteAddress,
  type Test,
  Turnaround,
  unservedRefusal,
  unservedState
} from "./catalog.ts"
import { Junction, type Lab } from "./junction.ts"
import { RADII, walletPrice } from "./quotes.ts"
import { When } from "./time.ts"

/** At most this many tests in one search, and this many matches kept for each. */
export const MAX_QUERIES = 30

export const MATCHES_PER_QUERY = 3

const STATE = /^[A-Za-z]{2}$/

/** Junction's per-order charges, as its estimate names them; every other priced component is per test. */
const ORDER_CHARGES = new Map([
  ["requisition_charge", "physician"],
  ["placed_order_charge", "order"],
  ["draw_charge", "draw"]
])

export interface SearchQuery {
  readonly tests: ReadonlyArray<string>
  readonly zip?: string | undefined
  readonly state?: string | undefined
  readonly radiusMiles: number
}

// ── what search_tests answers ─────────────────────────────────────────────────

const LabId = Schema.Literals(LAB_IDS)

const Price = Schema.Struct({
  card: Schema.String,
  card_cents: Schema.Int,
  wallet: Schema.String,
  wallet_cents: Schema.Int
})

const LabVersion = Schema.Struct({
  code: Schema.String.annotate({ description: "The lab's own test code, for quote's `tests`." }),
  junction_id: Schema.Int,
  name: Schema.String,
  reports: Schema.Array(Report).annotate({ description: "Every result this version reports, LOINC-coded." }),
  turnaround_days: Turnaround.annotate({
    description:
      "Calendar days from the draw to results: the median, typical (9 in 10 are in) and worst (19 in 20) over the last 90 days; `recent` is the same over the last 7, so a lab running slower this week shows."
  }),
  price: Schema.NullOr(Price).annotate({ description: "What this test adds to an order at this lab." }),
  price_note: Schema.optionalKey(Schema.String),
  required_questions: Schema.optionalKey(Schema.Array(Schema.String)).annotate({
    description:
      "Questions this lab requires answered with an order of this version. quote takes no answers, so it refuses a version that has any."
  })
})

const Match = Schema.Struct({
  name: Schema.String,
  type: Schema.NullOr(Schema.String),
  loinc_match: Schema.optionalKey(Schema.Boolean).annotate({
    description: "With both labs: whether every version reports the same LOINC codes."
  }),
  labs: Schema.Struct({
    quest: Schema.optionalKey(Schema.Array(LabVersion)),
    labcorp: Schema.optionalKey(Schema.Array(LabVersion))
  }).annotate({ description: "Each lab's versions of the test, closest first; usually one." })
})

const QueryResult = Schema.Struct({
  query: Schema.String,
  status: Schema.Literals(["found", "unpriced", "not_found"]),
  matches: Schema.Array(Match),
  more_matches: Schema.Int,
  reason: Schema.optionalKey(Schema.String)
})

const Fees = Schema.Struct({ ...Price.fields, junction_cents: Schema.Record(Schema.String, Schema.Int) })

const Draw = Schema.Struct({
  site_code: Schema.String,
  name: Schema.String,
  address: SiteAddress,
  distance_miles: Schema.Finite,
  timezone: Schema.String,
  booking_key: Schema.String,
  ...When.fields
})

const Draws = Schema.NullOr(Schema.Struct({ nearest: Draw, soonest: Draw }))

export const SearchResult = Schema.Struct({
  pricing: Schema.Struct({
    state: Schema.String,
    state_source: Schema.Literals(["given", "nearest_center"]),
    nearest_center: Schema.optionalKey(
      Schema.Struct({
        lab: LabId,
        site_code: Schema.String,
        name: Schema.String,
        city: Schema.String,
        state: Schema.String,
        distance_miles: Schema.Finite
      })
    )
  }),
  results: Schema.Array(QueryResult),
  order_fees: Schema.Struct({ quest: Schema.NullOr(Fees), labcorp: Schema.NullOr(Fees) }),
  zip: Schema.optionalKey(Schema.String),
  radius_miles: Schema.optionalKey(Schema.Int),
  draws: Schema.optionalKey(Schema.Struct({ quest: Draws, labcorp: Draws }))
})

type SearchResult = typeof SearchResult.Type

// ── prices ────────────────────────────────────────────────────────────────────

/** A price by card and by wallet (MPP or x402, 3% less). */
const priced = (card: number) => {
  const wallet = walletPrice(card)

  return { card_cents: card, card: money(card), wallet_cents: wallet, wallet: money(wallet) }
}

/**
 * Our markup split the way an order pays it: each test's lab charge + 10%, and the per-order fees + 10% + $2. Their
 * sum is quote's card price for the same tests (src/quotes.ts `cardPrice`) give or take rounding.
 */
const testCard = (labCents: number) => Math.floor((labCents * 110 + 50) / 100)

const feesCard = (feeCents: number) => Math.floor((feeCents * 110 + 50) / 100) + 200

/** An open time at a site, as a draw an agent can pass to quote's `slot`. */
const drawAt = (site: Site, time: OpenTime) => ({
  site_code: site.site_code,
  name: site.name,
  address: site.address,
  distance_miles: site.distance_miles,
  timezone: site.timezone,
  ...time
})

/**
 * One lab's nearest center (with its soonest time) and the soonest time at any center within the radius. `sites` come
 * nearest first, each with at least one open time.
 */
const draws = (sites: ReadonlyArray<Site>) => {
  const firsts = sites.flatMap((site) => site.times.slice(0, 1).map((time) => ({ site, time })))
  const soonest = firsts.toSorted((a, b) => Date.parse(a.time.start) - Date.parse(b.time.start))[0]
  const nearest = firsts[0]

  return nearest && soonest
    ? { nearest: drawAt(nearest.site, nearest.time), soonest: drawAt(soonest.site, soonest.time) }
    : null
}

/** One lab's estimate for every code: each marker's lab charge (by Junction's marker id) and the order's fees. */
const estimateAt = Effect.fn("search.estimateAt")(function* (lab: Lab, codes: ReadonlyArray<string>, state: string) {
  if (codes.length === 0) return null

  const estimate = yield* (yield* Junction)
    .estimatePricing(codes, state)
    .pipe(Effect.mapError(rejection(`Junction can't price these tests at ${LAB_NAMES[lab]}`)))

  const components = estimate.data[0]?.components ?? []
  const markers = new Map<string, number>()
  const fees: Record<string, number> = {}

  for (const component of components) {
    for (const [id, pricing] of Object.entries(component.marker_breakdown ?? {})) {
      if (pricing.base_amount_minor !== undefined) markers.set(id, pricing.base_amount_minor)
    }

    const fee = ORDER_CHARGES.get(component.id)

    if (fee !== undefined && component.pricing.base_amount_minor !== undefined) {
      fees[fee] = component.pricing.base_amount_minor
    }
  }

  const feeTotal = Object.values(fees).reduce((sum, cents) => sum + cents, 0)

  return {
    markers,
    fees: { ...priced(feesCard(feeTotal)), junction_cents: fees }
  }
})

// ── matching ──────────────────────────────────────────────────────────────────

/**
 * What a query answers: the tests one of whose versions it names exactly (a lab code, or the cleaned name), else
 * every match, single markers first; the first `MATCHES_PER_QUERY`, and how many more there were.
 */
const pick = (query: string, tests: ReadonlyArray<Test>) => {
  const asked = new Set([cleanName(query).toLowerCase(), normalizeQuery(query)])

  const exact = tests.filter((test) =>
    labsOf(test).some((lab) =>
      test[lab]!.some((v) => asked.has(v.code.toLowerCase()) || asked.has(cleanName(v.name).toLowerCase()))
    )
  )

  const matches = (exact.length > 0 ? exact : tests).slice(0, MATCHES_PER_QUERY)

  return { matches, more: tests.length - matches.length }
}

/** With both labs: whether every version of the test reports the same full set of LOINC codes. */
const loincMatch = (test: Test) => {
  const labs = labsOf(test)

  if (labs.length < 2) return undefined
  const sets = new Set(labs.flatMap((lab) => test[lab]!.map((v) => loincSet(v.reports) ?? "")))

  return sets.size === 1 && !sets.has("")
}

// ── search_tests ──────────────────────────────────────────────────────────────

/** What search_tests answers. */
export const searchWithPrices = Effect.fn("search.searchWithPrices")(function* (query: SearchQuery) {
  const state = query.state?.trim().toUpperCase()

  if (!query.zip && !state) {
    return yield* refusal(
      "location_needed",
      "Prices depend on the patient's state, and neither zip nor state was given.",
      {
        guidance: "zip prices for its state and adds the nearest and soonest draws; state prices without draws."
      }
    )
  }

  if (state && !STATE.test(state)) {
    return yield* refusal("invalid_arguments", `"${query.state}" isn't a two-letter US state.`, {
      guidance: "state takes a two-letter code such as TX.",
      details: { issues: [{ path: ["state"], message: "Expected a two-letter US state" }] }
    })
  }

  const unserved = unservedState({ state, zip: query.zip })

  if (unserved) return yield* unservedRefusal(unserved, "price them")

  const queries = [...new Set(query.tests.map((name) => name.trim()))]

  const [found, sites] = yield* Effect.all(
    [
      Effect.forEach(
        queries,
        (name) =>
          Effect.map(
            name.length > 0 ? searchTests(name) : Effect.succeed([]),
            (tests) => [name, pick(name, tests)] as const
          ),
        { concurrency: "unbounded" }
      ),
      Effect.forEach(
        LAB_IDS,
        (lab) =>
          Effect.map(
            query.zip ? openSites(lab, query.zip, query.radiusMiles) : Effect.succeed([]),
            (open): readonly [Lab, ReadonlyArray<Site>] => [lab, open]
          ),
        { concurrency: "unbounded" }
      )
    ],
    { concurrency: "unbounded" }
  )

  const byQuery = new Map(found)
  const near = new Map<Lab, ReadonlyArray<Site>>(sites)
  const at = (lab: Lab) => near.get(lab) ?? []
  const nearestSite = LAB_IDS.flatMap(at).toSorted((a, b) => a.distance_miles - b.distance_miles)[0]
  const pricedState = state ?? nearestSite?.address.state

  if (!pricedState) {
    const wider = RADII.filter((r) => r >= 50 && r > query.radiusMiles)

    return yield* refusal(
      "no_centers_nearby",
      `There's no patient service center bloodwork.sh can book within ${query.radiusMiles} miles of ${query.zip}, so there's no state to price for.`,
      {
        guidance: `${wider.length > 0 ? `radius_miles ${wider.join(" or ")} searches wider; ` : ""}state prices without a center.`,
        details: { zip: query.zip ?? null, radius_miles: query.radiusMiles, wider }
      }
    )
  }

  const everyTest = found.flatMap(([, picked]) => picked.matches)

  const estimates = new Map(
    yield* Effect.forEach(
      LAB_IDS,
      (lab) =>
        Effect.map(
          estimateAt(lab, [...new Set(everyTest.flatMap((test) => (test[lab] ?? []).map((v) => v.code)))], pricedState),
          (estimate) => [lab, estimate] as const
        ),
      { concurrency: "unbounded" }
    )
  )

  const matchOf = (test: Test) => {
    const labs: { -readonly [L in Lab]?: ReadonlyArray<typeof LabVersion.Type> } = {}

    for (const lab of labsOf(test)) {
      labs[lab] = test[lab]!.map((v) => {
        const cents = estimates.get(lab)?.markers.get(String(v.id))

        return {
          code: v.code,
          junction_id: v.id,
          name: v.name,
          reports: v.reports,
          turnaround_days: v.turnaround_days,
          ...(v.questions.length > 0 ? { required_questions: v.questions } : {}),
          ...(cents === undefined
            ? { price: null, price_note: `Junction has no price for this test at ${LAB_NAMES[lab]} in ${pricedState}.` }
            : { price: priced(testCard(cents)) })
        }
      })
    }

    const match = loincMatch(test)

    return { name: test.name, type: test.type, ...(match === undefined ? {} : { loinc_match: match }), labs }
  }

  const resultOf = (asked: string): typeof QueryResult.Type => {
    const picked = byQuery.get(asked.trim())!
    const matches = picked.matches.map(matchOf)
    const base = { query: asked, matches, more_matches: picked.more }

    if (matches.length === 0) {
      return {
        ...base,
        status: "not_found",
        reason: `No orderable test at Quest or Labcorp matches "${asked.trim()}" by name or code.`
      }
    }

    const anyPrice = matches.some((m) => LAB_IDS.some((lab) => m.labs[lab]?.some((v) => v.price !== null)))

    return anyPrice
      ? { ...base, status: "found" }
      : { ...base, status: "unpriced", reason: `Junction has no price for these in ${pricedState}.` }
  }

  const result: SearchResult = {
    pricing: state
      ? { state: pricedState, state_source: "given" }
      : {
          state: pricedState,
          state_source: "nearest_center",
          ...(nearestSite
            ? {
                nearest_center: {
                  lab: nearestSite.lab,
                  site_code: nearestSite.site_code,
                  name: nearestSite.name,
                  city: nearestSite.address.city,
                  state: nearestSite.address.state,
                  distance_miles: nearestSite.distance_miles
                }
              }
            : {})
        },
    results: query.tests.map(resultOf),
    order_fees: { quest: estimates.get("quest")?.fees ?? null, labcorp: estimates.get("labcorp")?.fees ?? null },
    ...(query.zip
      ? {
          zip: query.zip,
          radius_miles: query.radiusMiles,
          draws: { quest: draws(at("quest")), labcorp: draws(at("labcorp")) }
        }
      : {})
  }

  return result
})
