// Writes bloodwork-site's src/labTests/catalog.json, the snapshot its test and panel pages (/tests/<slug>,
// /panels/<slug>) are built from, and markers.json, every test and panel the labs run that quote can order (the
// /tests and /panels lists).
//
// The prices are Junction's catalog's: `GET /v3/lab_tests/markers?include_pricing=true` pages through every à-la-carte
// marker at Quest and Labcorp with its lab charge (a base, and a modifier per group of states). An order's estimate is
// that charge plus the lab's per-order fees (the physician's order, the placed order, the draw), which one estimate
// per lab and state reads. So a version's price in a state is cardPrice(fees + its lab charge), as quote prices an
// order of that one test, and a page never shows a price quote wouldn't charge, as long as the snapshot is current:
// each lab's probe is estimated in every state and every page's version in one, and a total that isn't the fees plus
// the catalog's charge fails the run.
//
// catalog.json: for each test in src/labTests/list.ts, the match the Worker's own searchTests finds (each lab's
// versions, what they report, turnaround), for each panel the version searchTests finds for each lab's code. A version
// Junction prices in no state we serve is left out. markers.json leaves out a marker without a price, and one whose lab
// requires answers with the order (src/catalog.ts `requiredQuestions`), which quote refuses. `--check` reads
// everything again and fails on any difference, without writing. Reads the Junction that production quotes from
// (`JUNCTION_API_KEY` in .env.junction).
//
//   bun run sync:tests            (from apps/bloodwork)
//   bun run sync:tests --check

import { ENTRIES, type Entry } from "bloodwork-site/src/labTests/list"
import type { Lab, MarkerRow, Price, Snapshot, TestSnapshot, Version } from "bloodwork-site/src/labTests/snapshot"
import { Effect, Layer, ManagedRuntime } from "effect"
import { FetchHttpClient } from "effect/http"
import type { MarkerPricing } from "../src/junction.ts"
import { cardPrice, walletPrice } from "../src/prices.ts"

const {
  cleanName,
  LAB_IDS,
  requiredQuestions,
  searchTests: searchTestsEffect,
  unservedState
} = await import("../src/catalog.ts")

const { Junction, JUNCTION_API_URL, JunctionConfig, LABS } = await import("../src/junction.ts")

/** Junction's client, with the key from the process's environment. */
const runtime = ManagedRuntime.make(Junction.layer.pipe(Layer.provide([JunctionConfig.layer, FetchHttpClient.layer])))

const junction = <A, E>(f: (j: (typeof Junction)["Service"]) => Effect.Effect<A, E>) =>
  runtime.runPromise(Effect.flatMap(Junction, f))

const searchTests = (name: string) => runtime.runPromise(searchTestsEffect(name))

type LabOption = NonNullable<Awaited<ReturnType<typeof searchTests>>[number]["quest"]>[number]

const OUT = new URL("../../bloodwork-site/src/labTests/catalog.json", import.meta.url).pathname

const MARKERS_OUT = new URL("../../bloodwork-site/src/labTests/markers.json", import.meta.url).pathname

const CHECK = process.argv.includes("--check")

const STATES = (
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA " +
  "RI SC SD TN TX UT VT VA WA WV WI WY"
)
  .split(" ")
  .filter((state) => unservedState({ state }) === undefined)

// Runs `run` over `items`, `width` at a time, keeping their order.
const pooled = async <T, R>(items: ReadonlyArray<T>, width: number, run: (item: T) => Promise<R>) => {
  const out: Array<R> = []
  let next = 0

  const worker = async () => {
    while (next < items.length) {
      const index = next++
      out[index] = await run(items[index]!)
    }
  }

  await Promise.all(Array.from({ length: width }, worker))

  return out
}

// What Junction's estimate charges once per order at a lab, whatever the tests (the physician's order, the placed order,
// the draw), and their sum, in Junction's cents: never written out, only added to each marker's lab charge.
type Fee = {
  readonly requisition_cents: number
  readonly placed_order_cents: number
  readonly draw_cents: number
  readonly junction_cents: number
}

// Each lab's per-order fees by state, from every priced estimate.
const fees: Record<Lab, Map<string, Fee>> = { quest: new Map(), labcorp: new Map() }

// Every orderable à-la-carte marker at both labs, with the catalog's lab charge for it, by Junction's marker id.
const everyMarker = async () => {
  const read = (page: number) =>
    junction((j) => j.searchMarkers({ labs: LAB_IDS, aLaCarte: true, includePricing: true, size: 100, page }))

  const first = await read(1)

  const rest = await pooled(
    Array.from({ length: first.pages - 1 }, (_, index) => index + 2),
    6,
    read
  )

  return new Map(
    [first, ...rest].flatMap((page) =>
      page.markers.map((marker) => [marker.id, { marker, pricing: page.pricing?.data[String(marker.id)] }] as const)
    )
  )
}

// The catalog's lab charge in `state`: the base plus the modifier for the state's group; undefined where Junction has
// no price. A modifier with any other condition (a reflex test) isn't part of an order's estimate.
const chargeIn = (pricing: MarkerPricing | undefined, state: string) => {
  if (pricing?.base_amount_minor === undefined) return undefined

  let cents = pricing.base_amount_minor

  for (const modifier of pricing.modifiers ?? []) {
    if (modifier.keys.length !== 1 || !modifier.conditions.us_state?.any_of.includes(state)) continue

    if (typeof modifier.delta_amount_minor !== "number") throw new Error(`a state's price in ${state} is a range`)
    cents += modifier.delta_amount_minor
  }

  return cents
}

// What quote's estimate totals for an order of this one code in `state` (src/quotes.ts), or undefined if unpriced;
// a priced one's per-order fees go into `fees`.
const estimate = async (lab: Lab, code: string, state: string) => {
  const set = (await junction((j) => j.estimatePricing([code], state))).data[0]
  const total = set?.aggregate_pricing.base_amount_minor

  if (!set || total === undefined) return undefined

  const component = (id: string) => {
    const cents = set.components.find((c) => c.id === id)?.pricing.base_amount_minor

    if (cents === undefined) throw new Error(`Junction's estimate for ${lab} ${code} in ${state} has no ${id}`)

    return cents
  }

  const requisition_cents = component("requisition_charge")
  const placed_order_cents = component("placed_order_charge")
  const draw_cents = component("draw_charge")
  const junction_cents = requisition_cents + placed_order_cents + draw_cents

  if (junction_cents + component("lab_charge") !== total)
    throw new Error(`Junction's estimate for ${lab} ${code} in ${state} isn't its fees plus the lab charge`)

  const fee = { requisition_cents, placed_order_cents, draw_cents, junction_cents }
  const seen = fees[lab].get(state)

  if (seen && JSON.stringify(seen) !== JSON.stringify(fee))
    throw new Error(`Junction's per-order fees at ${lab} in ${state} differ by test (${code})`)
  fees[lab].set(state, fee)

  return total
}

const markers = await everyMarker()

console.log(`${markers.size} markers in Junction's catalog`)

// What an order of this one marker totals in `state`: the lab's fees there plus the catalog's charge, or undefined
// where either is missing.
const totalIn = (lab: Lab, id: number, state: string) => {
  const fee = fees[lab].get(state)
  const charge = chargeIn(markers.get(id)?.pricing, state)

  return fee === undefined || charge === undefined ? undefined : fee.junction_cents + charge
}

// The marker's prices across the states, cheapest first; states with the same price share an entry.
const pricesOf = (lab: Lab, id: number): Array<Price> => {
  const byCents = new Map<number, Array<string>>()

  for (const state of STATES) {
    const cents = totalIn(lab, id, state)

    if (cents !== undefined) byCents.set(cents, [...(byCents.get(cents) ?? []), state])
  }

  return [...byCents]
    .toSorted(([a], [b]) => a - b)
    .map(([cents, states]) => {
      const card = cardPrice(cents)

      return { card_cents: card, wallet_cents: walletPrice(card), states }
    })
}

// Fails unless Junction's estimate for this one code in `state` is the fees plus the catalog's charge.
const verify = async (lab: Lab, option: { readonly code: string; readonly id: number }, state: string) => {
  const estimated = await estimate(lab, option.code, state)
  const computed = totalIn(lab, option.id, state)

  if (estimated !== computed)
    throw new Error(
      `${lab} ${option.code} in ${state}: Junction estimates ${estimated}, its catalog and fees give ${computed}`
    )
}

const versionOf = async (lab: Lab, option: LabOption): Promise<Version> => {
  if (!markers.has(option.id)) throw new Error(`${lab} ${option.code} isn't in Junction's catalog`)
  const prices = pricesOf(lab, option.id)

  if (prices.length > 0) await verify(lab, option, prices[0]!.states[0]!)

  return {
    code: option.code,
    name: cleanName(option.name),
    reports: option.reports.map(({ name, loinc, unit }) => ({ name, loinc, unit })),
    turnaround_days: { typical: option.turnaround_days.typical, worst: option.turnaround_days.worst },
    prices
  }
}

const tests: Record<string, TestSnapshot> = {}

// A test's match: the one searchTests groups with a version of that name, at both labs.
const testMatch = async (query: string, version: string) => {
  const wanted = version.toLowerCase()

  const match = (await searchTests(query)).find((test) =>
    LAB_IDS.some((lab) => test[lab]?.some((option) => cleanName(option.name).toLowerCase() === wanted))
  )

  if (!match?.quest?.length || !match.labcorp?.length)
    throw new Error(`searchTests("${query}") has no "${version}" at both labs`)

  return { name: match.name, type: match.type, quest: match.quest, labcorp: match.labcorp }
}

// A panel's match: each lab's version with exactly its code (searching a code answers that version).
const panelMatch = async (codes: { readonly quest: string; readonly labcorp: string }) => {
  const byCode = async (lab: "quest" | "labcorp") => {
    const option = (await searchTests(codes[lab])).flatMap((test) => test[lab] ?? []).find((o) => o.code === codes[lab])

    if (!option) throw new Error(`searchTests("${codes[lab]}") has no ${lab} version with that code`)

    return option
  }

  const [quest, labcorp] = await Promise.all([byCode("quest"), byCode("labcorp")])

  return { name: cleanName(quest.name), type: "panel", quest: [quest], labcorp: [labcorp] }
}

const matchOf = (entry: Entry) =>
  entry.kind === "test" ? testMatch(entry.query, entry.version) : panelMatch(entry.codes)

// Each lab's per-order fees in every state, from an estimate of one priced marker there (its probe), each checked
// against the catalog's charge.
for (const lab of LAB_IDS) {
  const probe = [...markers.values()].find(
    ({ marker, pricing }) =>
      marker.lab_id === LABS[lab] && marker.is_orderable && marker.provider_id && chargeIn(pricing, STATES[0]!)
  )?.marker

  if (!probe?.provider_id) throw new Error(`Junction's catalog prices nothing at ${lab}`)
  const option = { code: probe.provider_id, id: probe.id }

  await pooled(STATES, 12, (state) => estimate(lab, option.code, state))
  await pooled(STATES, 12, (state) => verify(lab, option, state))
  console.log(`${lab}: fees in ${fees[lab].size} states (probe ${option.code})`)
}

// A lab's versions of the match that Junction prices somewhere we serve; a test needs one at each lab.
const pricedVersions = async (slug: string, lab: Lab, options: ReadonlyArray<LabOption>) => {
  const versions = (await Promise.all(options.map((option) => versionOf(lab, option)))).filter(
    (version) => version.prices.length > 0
  )

  if (versions.length === 0) throw new Error(`${slug}: Junction prices no ${lab} version in any state we serve`)

  return versions
}

for (const entry of ENTRIES) {
  const match = await matchOf(entry)

  const [quest, labcorp] = await Promise.all([
    pricedVersions(entry.slug, "quest", match.quest),
    pricedVersions(entry.slug, "labcorp", match.labcorp)
  ])

  tests[entry.slug] = { name: match.name, type: match.type, quest, labcorp }

  console.log(`${entry.slug}: ${quest.length} Quest, ${labcorp.length} Labcorp`)
}

// Every marker quote can order, by name: priced somewhere we serve, and asking nothing the order can't answer.
const rows: Array<MarkerRow> = [...markers.values()]
  .flatMap(({ marker }) => {
    const lab = LAB_IDS.find((id) => LABS[id] === marker.lab_id)

    if (!lab || !marker.provider_id || !marker.is_orderable || requiredQuestions(marker).length > 0) return []
    const cards = pricesOf(lab, marker.id).map((price) => price.card_cents)

    if (cards.length === 0) return []

    return [
      {
        lab,
        code: marker.provider_id,
        name: cleanName(marker.name),
        panel: marker.type === "panel",
        results: marker.expected_results?.length ?? 0,
        card_cents: { low: Math.min(...cards), high: Math.max(...cards) }
      }
    ]
  })
  .toSorted((a, b) => a.name.localeCompare(b.name, "en") || a.lab.localeCompare(b.lab) || a.code.localeCompare(b.code))

const snapshot: Snapshot = {
  checked: new Date().toISOString().slice(0, 10),
  junction: new URL(JUNCTION_API_URL).host,
  states: STATES,
  tests
}

if (CHECK) {
  const saved: Snapshot = JSON.parse(await Bun.file(OUT).text())

  const savedRows: Array<MarkerRow> = JSON.parse(await Bun.file(MARKERS_OUT).text())

  const stale = [
    ...(saved.junction === snapshot.junction ? [] : [`junction: ${saved.junction} → ${snapshot.junction}`]),
    ...(JSON.stringify(savedRows) === JSON.stringify(rows) ? [] : ["markers.json"]),
    ...(JSON.stringify(saved.states) === JSON.stringify(snapshot.states) ? [] : ["states"]),
    ...ENTRIES.filter((entry) => JSON.stringify(saved.tests[entry.slug]) !== JSON.stringify(tests[entry.slug])).map(
      (entry) => entry.slug
    )
  ]

  if (stale.length > 0) {
    console.error(`catalog.json (checked ${saved.checked}) differs from Junction: ${stale.join(", ")}`)
    process.exit(1)
  }

  console.log(`catalog.json (checked ${saved.checked}) matches Junction`)
} else {
  await Bun.write(OUT, `${JSON.stringify(snapshot, null, 2)}\n`)
  await Bun.write(MARKERS_OUT, `${JSON.stringify(rows, null, 2)}\n`)
  console.log(`wrote ${OUT} and ${rows.length} markers to ${MARKERS_OUT}`)
}
