// The shape of catalog.json: what apps/bloodwork's scripts/sync-tests.ts read from Junction for each test in list.ts,
// through the Worker's own searchTests and Junction's estimate, priced with quote's own cardPrice/walletPrice. A price
// is what quote charges for an order of that one version alone, per state; states with the same price share an entry.

export type Report = { readonly name: string; readonly loinc: string | null; readonly unit: string | null }

export type Price = {
  readonly card_cents: number
  readonly wallet_cents: number
  readonly states: ReadonlyArray<string>
}

export type Version = {
  // The lab's own test code, what quote's `tests` takes.
  readonly code: string
  readonly name: string
  readonly reports: ReadonlyArray<Report>
  readonly turnaround_days: { readonly typical: number | null; readonly worst: number | null }
  // The states Junction prices it in, never none (sync-tests leaves an unpriced version out).
  readonly prices: ReadonlyArray<Price>
}

export type Lab = "quest" | "labcorp"

export type TestSnapshot = {
  readonly name: string
  readonly type: string | null
  readonly quest: ReadonlyArray<Version>
  readonly labcorp: ReadonlyArray<Version>
}

export type Snapshot = {
  // The day the prices were read (YYYY-MM-DD).
  readonly checked: string
  // Junction's API the prices came from: production's (sync:tests reads .env.junction), whatever this build's mode.
  readonly junction: string
  // Every state (and DC) priced: all but New York, New Jersey and Rhode Island.
  readonly states: ReadonlyArray<string>
  readonly tests: Readonly<Record<string, TestSnapshot>>
}

// A row of markers.json: a test or panel a lab runs that quote can order, from Junction's whole catalog. `card_cents`
// is the lowest and highest card price of an order of it alone across the states we serve, as a `Version`'s prices are.
export type MarkerRow = {
  readonly lab: Lab
  // The lab's own test code, what quote's `tests` takes.
  readonly code: string
  readonly name: string
  readonly panel: boolean
  // How many results the lab reports for it.
  readonly results: number
  readonly card_cents: { readonly low: number; readonly high: number }
}
