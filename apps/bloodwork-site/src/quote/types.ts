// What the quote page (`/q/<id>`, routes/q.$qid.tsx) renders: the Worker builds it (apps/bloodwork's src/session.ts)
// for the first render, as request context, and answers it again from `/q/<id>/state` and after each edit. The page
// is open to whoever has the quote's id, so it never carries the patient's email, only enough of it to recognise.

export type LabId = "quest" | "labcorp"

export type QuoteTest = {
  readonly name: string
  /** The chosen lab's code for it. */
  readonly code: string | null
  /** Its share of the card price; null on a quote priced before it was kept. */
  readonly card_cents: number | null
  /** What the lab reports for it. */
  readonly results: ReadonlyArray<string>
}

export type QuoteStep = {
  readonly key: "paid" | "ordered" | "booked" | "drawn" | "results"
  readonly state: "done" | "current" | "upcoming"
  readonly at: string | null
}

export type QuoteOrder = {
  readonly status: "paid" | "ordered" | "booked" | "drawn" | "resulted" | "cancelled" | "failed"
  readonly amount_cents: number
  readonly rail: "card" | "wallet"
  readonly appointment: {
    readonly local: string
    readonly site_name: string | null
    readonly line1: string
    readonly city: string
    readonly code: string | null
    readonly cancelled: boolean
  } | null
  readonly steps: ReadonlyArray<QuoteStep>
}

export type QuoteState = {
  readonly id: string
  /** Moves whenever the quote or its order changes; the page re-renders only when it does. */
  readonly version: string
  readonly expired: boolean
  readonly first_name: string
  readonly email_masked: string
  readonly lab: LabId
  readonly lab_name: string
  readonly zip: string
  readonly radius_miles: number
  readonly fasting: boolean
  readonly tests: ReadonlyArray<QuoteTest>
  readonly fees: ReadonlyArray<{ readonly name: string; readonly card_cents: number }>
  readonly labs: ReadonlyArray<{
    readonly lab: LabId
    readonly name: string
    readonly card_cents: number
    readonly nearby_slot: boolean
  }>
  /** Labs that don't run every test. */
  readonly missing_labs: ReadonlyArray<string>
  /** What the patient pays, by card and by wallet. */
  readonly price: { readonly card_cents: number; readonly wallet_cents: number }
  readonly slot: {
    readonly booking_key: string
    readonly local: string
    readonly site_name: string
    readonly line1: string
    readonly city: string
  } | null
  readonly consent: {
    readonly given_at: string | null
    readonly results_opt_in: boolean | null
    /** The page was opened from the emailed link, so consent can be given here. */
    readonly can_give: boolean
    readonly needs_address: boolean
    readonly results_default: boolean
  }
  readonly order: QuoteOrder | null
  readonly stripe_key: string
}

/** The page's first render: the state, the emailed link's token when it's valid, and a notice to show. */
export type QuotePage = {
  readonly state: QuoteState
  readonly token: string | null
  readonly notice: string | null
}
