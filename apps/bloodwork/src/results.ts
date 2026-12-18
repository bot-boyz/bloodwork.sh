// Results, read from Junction on every request and never stored: `get_results` (src/mcp.ts) answers the structured
// results and a signed link to the lab's PDF, only to an agent the patient lets see them (`results_opt_in`); the PDF is
// served at `/results/<quoteId>.pdf?t=…`, from Junction each time, to whoever holds a valid link (the patient's emailed
// link works whatever they chose for their agent). The patient can change that choice on their orders page
// (src/ordersPage.ts).
import { Config, Effect, Schema } from "effect"
import { refusal } from "./catalog.ts"
import { Junction, orAbsent } from "./junction.ts"
import { findOrder } from "./orderStore.ts"
import { quoteById } from "./quotes.ts"
import { expiryOf, signResults, verifyResults } from "./token.ts"
import { trackingOf } from "./tracking.ts"

/** How long get_results' PDF link lasts. */
const AGENT_LINK_DAYS = 1

/** Junction's results, or undefined before there are any (a 404). */
export const resultsOf = (orderId: string) => Effect.flatMap(Junction, (j) => orAbsent(j.results(orderId)))

/** A signed link to the lab's PDF, `days` long. */
export const resultsLink = Effect.fn("results.resultsLink")(function* (quoteId: string, days: number) {
  const token = yield* signResults(quoteId, days)
  const origin = yield* Config.String("ORIGIN")

  return { url: `${origin}/results/${quoteId}.pdf?t=${token}`, expiresAt: expiryOf(token).toISOString() }
})

/** What get_results answers. */
export const ResultsView = Schema.Struct({
  quote_id: Schema.String,
  report: Schema.Struct({
    status: Schema.String.annotate({ description: "partial or final." }),
    interpretation: Schema.String,
    laboratory: Schema.String,
    collected_at: Schema.NullOr(Schema.String),
    reported_at: Schema.String
  }),
  results: Schema.Array(
    Schema.Struct({
      marker: Schema.String,
      value: Schema.NullOr(Schema.Finite),
      result: Schema.String,
      unit: Schema.NullOr(Schema.String),
      range: Schema.Struct({
        min: Schema.NullOr(Schema.Finite),
        max: Schema.NullOr(Schema.Finite),
        text: Schema.NullOr(Schema.String)
      }),
      interpretation: Schema.String.annotate({ description: "normal, abnormal or critical." }),
      loinc: Schema.NullOr(Schema.String),
      notes: Schema.NullOr(Schema.String)
    })
  ),
  missing_results: Schema.Int,
  pdf_url: Schema.String,
  pdf_expires_at: Schema.String
})

/** `get_results`: the order's results as Junction reports them, or a refusal. */
export const getResults = Effect.fn("results.getResults")(function* (quoteId: string) {
  const quote = yield* quoteById(quoteId)
  const order = yield* findOrder(quote.id)

  if (!order?.junction_order_id) {
    return yield* refusal("not_ordered", "This quote hasn't been ordered, so there are no results.", {
      guidance: "get_order shows where the quote stands.",
      details: { status: order?.status ?? "unordered" }
    })
  }

  if (quote.results_opt_in !== true) {
    return yield* refusal("results_not_shared", "The patient chose not to share their results with you.", {
      guidance:
        "bloodwork.sh emails the patient their results. The patient can turn on sharing for this quote at bloodwork.sh/orders (a link emailed to them); this call answers the results from then on.",
      details: { orders_page: `${yield* Config.String("ORIGIN")}/orders` }
    })
  }

  const orderId = order.junction_order_id

  const results = yield* resultsOf(orderId)

  if (!results) {
    const due = (yield* trackingOf(quote, order))?.results

    return yield* refusal(
      "results_pending",
      `The results aren't in yet${due?.expected_on ? ` (expected by ${due.expected_on})` : ""}.`,
      {
        guidance:
          "The results.ready event fires when they are in; the same call answers them then. get_order's order.tracking has the dates and each test's status.",
        details: due?.expected_on ? { expected_on: due.expected_on, latest_on: due.latest_on, status: due.status } : {}
      }
    )
  }

  const pdf = yield* resultsLink(quote.id, AGENT_LINK_DAYS)

  const view: typeof ResultsView.Type = {
    quote_id: quote.id,
    ...reportView(results),
    pdf_url: pdf.url,
    pdf_expires_at: pdf.expiresAt
  }

  return view
})

/** Junction's results as get_results (and the patient's data download, src/ordersPage.ts) answer them. */
export const reportView = (results: NonNullable<Effect.Success<ReturnType<typeof resultsOf>>>) => ({
  report: {
    status: results.metadata.status,
    interpretation: results.metadata.interpretation,
    laboratory: results.metadata.laboratory,
    collected_at: results.metadata.date_collected,
    reported_at: results.metadata.date_reported
  },
  results: results.results.map((r) => ({
    marker: r.name,
    value: r.value ?? null,
    result: r.result,
    unit: r.unit,
    range: { min: r.min_range_value, max: r.max_range_value, text: r.reference_range },
    interpretation: r.interpretation,
    loinc: r.loinc,
    notes: r.notes
  })),
  missing_results: results.missing_results?.length ?? 0
})

/** `GET /results/<quoteId>.pdf?t=…`: the lab's report from Junction, behind a signed link. */
export const resultsPdf = Effect.fn("results.resultsPdf")(function* (quoteId: string, token: string | null) {
  if (!(yield* verifyResults(quoteId, token))) {
    return new Response("This link has expired. Ask for a new one.", { status: 403 })
  }

  const orderId = (yield* findOrder(quoteId))?.junction_order_id

  if (!orderId) return new Response("Not found", { status: 404 })

  const pdf = yield* orAbsent((yield* Junction).resultPdf(orderId))

  if (!pdf) return new Response("The results aren't in yet.", { status: 404 })

  return new Response(pdf, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="results-${quoteId}.pdf"`,
      "cache-control": "private, no-store"
    }
  })
})
