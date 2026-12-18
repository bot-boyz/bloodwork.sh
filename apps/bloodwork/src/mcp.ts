// bloodwork.sh's MCP server, at the root of mcp.bloodwork.sh (mcp.localhost:8710 in dev; src/index.ts routes the
// host): stateless MCP 2026-07-28. Tools: search_tests reads Junction's catalog and
// prices each test for a state, with the nearest and soonest draws (src/search.ts); find_slots lists PSC availability
// (src/catalog.ts); quote makes or revises a draft order and emails the patient the
// consent link (src/quotes.ts); handoff answers the quote's page (src/session.ts); order pays and places it, behind a
// payment middleware that answers JSON-RPC -32042 (src/ordering.ts, src/payment.ts); get_order, reschedule and
// cancel_order follow it, and get_results reads the results (src/results.ts). Every tool declares an outputSchema: its
// success shape or the error shape, and every answer is encoded through it. A refusal, bad arguments included, is an
// `isError` result whose `structuredContent.error` has a code, message, guidance, retryable and details (catalog.ts
// `Refusal`); anything else is logged and answers `internal`. A tool that answers a quote adds `next`, the calls the
// quote is waiting on (ordering.ts `nextFor`). A caller is known only by what it holds: a quote's id. The server
// declares the Events extension; src/index.ts routes its `events/*` methods to src/events.ts. find_slots, quote, handoff
// and get_order carry the MCP App (one `ui://` page, apps/bloodwork-site's src/widget/): hosts that render it show
// find_slots' times in the slot picker and a quote's consent and payment as they land; the text answers are complete
// without it.
import { D1Client } from "@effect/sql-d1"
import { Cause, Config, Context, Effect, Layer, Option, Result as Outcome, Schema, SchemaIssue } from "effect"
import { D1 } from "effect-cf"
import { type JsonObject, Paid } from "effect-monetization"
import { paywall } from "effect-monetization/mcp"
import { McpProtocol, McpSchema, McpServer } from "effect/ai"
import { Reactivity } from "effect/reactivity"
import { addFeedbackTool } from "mcp-feedback"
import { RailsConfig } from "payments"
// The MCP App, one HTML page (apps/bloodwork-site's vite.widget.config.ts, built before the Worker).
import widget from "../../bloodwork-site/build/widget.html?raw"
import { toolCalled } from "./analytics.ts"
import { asRefusal, findSlots, LAB_IDS, Next, Refusal, refusal, refusalFor, SlotsResult, ToolError } from "./catalog.ts"
import { EVENTS_EXTENSION } from "./events.ts"
import { CONSENTS } from "./junction.ts"
import { cancelOrder, orderOverMcp, orderPrice, OrderView, orderView, reschedule, withNext } from "./ordering.ts"
import { DEFAULT_RADIUS, pageUrl, quote, QUOTE_HOURS, QUOTE_ID, quoteById, QuoteView, RADII } from "./quotes.ts"
import { getResults, ResultsView } from "./results.ts"
import { MATCHES_PER_QUERY, MAX_QUERIES, SearchResult, searchWithPrices } from "./search.ts"
import type { WorkerServices } from "./services.ts"

const Lab = Schema.Literals(LAB_IDS).annotate({ description: "quest (Quest Diagnostics) or labcorp (Labcorp)." })

const QuoteId = Schema.String.check(Schema.isPattern(QUOTE_ID)).annotate({ description: "The quote's id, from quote." })

const Zip = Schema.String.check(Schema.isPattern(/^\d{5}$/)).annotate({ description: "A five-digit US ZIP code." })

const Radius = Schema.Literals(RADII).annotate({
  description: `Search radius in miles: 10, 20, 25, 50 or 100 (default ${DEFAULT_RADIUS}).`
})

const Day = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/))

const SlotChoice = Schema.Struct({
  lab: Lab,
  site_code: Schema.String.annotate({ description: "The site's site_code, from find_slots." }),
  booking_key: Schema.String.annotate({ description: "The time's booking_key, from find_slots." })
}).annotate({
  description:
    "A time at a patient service center, from find_slots. It's a preference: nothing is held until the order is placed."
})

const Test = Schema.Struct({
  quest: Schema.optional(Schema.String).annotate({ description: "Quest's code for the test." }),
  labcorp: Schema.optional(Schema.String).annotate({ description: "Labcorp's code for the test." })
}).annotate({
  description:
    "One test, as each lab codes it (a search_tests result's codes). Give every lab's code you have: a lab is offered only if it has a code for every test."
})

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: true, idempotentHint: true }

const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: true, idempotentHint: false }

const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: true, idempotentHint: true }

type Params = Schema.Top & { readonly DecodingServices: never }

type Result = Schema.Top & { readonly EncodingServices: never }

/** A tool; its `handle` may fail any way, since every failure is answered as a refusal (`Tools`). */
interface Tool<S extends Params, R extends Result, E = unknown> {
  readonly name: string
  readonly title: string
  readonly description: string
  readonly params: S
  /** The success shape: the tool's outputSchema (beside `ToolError`), and what every answer is encoded through. */
  readonly result: R
  readonly annotations: typeof READ | typeof WRITE | typeof DESTRUCTIVE
  /** The MCP App shows its result: find_slots' as the slot picker, a quote's as its status card. */
  readonly widget?: true
  readonly handle: (args: S["Type"]) => Effect.Effect<R["Type"], E, WorkerServices>
}

const tool = <S extends Params, R extends Result, E>(spec: Tool<S, R, E>) => spec

/** What quote answers: the quote as get_order shows it, the consent email's outcome, and `next`. */
const QuoteResult = Schema.Struct({
  ...QuoteView.fields,
  consent_email: Schema.optionalKey(Schema.String),
  next: Schema.optionalKey(Schema.Array(Next))
})

const HandoffResult = Schema.Struct({
  url: Schema.String,
  expires_at: Schema.String,
  consent_given: Schema.Boolean
})

const TOOLS = [
  tool({
    name: "search_tests",
    title: "Search and price blood tests",
    description: [
      "Finds and prices every blood test you name, in one call: pass `tests` as names or lab codes, e.g. ['apob',",
      "'hemoglobin a1c', 'vitamin d', '5224'], such as every marker you want rechecked. Give the patient's `zip` (or",
      "`state`). `results[i]` answers `tests[i]`, with `status` found, unpriced or not_found (and a `reason`). A query",
      "that names a test exactly (a lab code or its full name) answers that test; otherwise `matches` are the closest",
      `${MATCHES_PER_QUERY}, single markers before panels, and \`more_matches\` counts the rest. A match is one test across`,
      "the labs, grouped by the LOINC codes it reports: `labs.quest` and `labs.labcorp` list each lab's versions of it",
      "(usually one; a lab's variants of the same analyte side by side), each with its code, `reports` (every result it",
      "reports, with the lab's result code, LOINC code and unit, so an earlier report's codes can be matched),",
      "`turnaround_days` and `price`: what that test adds to an order at that lab, by card and by wallet (MPP or x402,",
      "3% less). `loinc_match` says whether both labs' versions report the same LOINC codes (comparable as LOINC defines",
      "them; the assay and reference ranges can still differ). `order_fees` is each lab's physician, order and draw",
      "fees, charged once per order however many tests it has: an order costs its tests' prices plus that lab's fees;",
      "quote gives the exact total. `pricing.state_source` says whether the state priced was given or is the nearest",
      "center's (a ZIP near a state line can price the next state; quote re-prices for the patient's address). A price",
      "check needs no patient details and sends nothing to anyone. With a `zip`, `draws` gives each lab's nearest",
      "center with its soonest open time, and the soonest open time at any center within the radius (`booking_key` for",
      "quote's `slot`). Pass the codes to quote as they are."
    ].join(" "),
    params: Schema.Struct({
      tests: Schema.Array(Schema.String.check(Schema.isMinLength(2)))
        .check(Schema.isMinLength(1), Schema.isMaxLength(MAX_QUERIES))
        .annotate({ description: `Tests to find, each a name or a lab code (1–${MAX_QUERIES}).` }),
      zip: Schema.optional(Zip).annotate({
        description: "The patient's ZIP: prices for its state, and the nearest and soonest draws. Give this or state."
      }),
      state: Schema.optional(Schema.String).annotate({
        description: "The patient's state (two letters), for prices without draws. Give this or zip."
      }),
      radius_miles: Schema.optional(Radius)
    }),
    result: SearchResult,
    annotations: READ,
    handle: (args) =>
      searchWithPrices({
        tests: args.tests,
        zip: args.zip,
        state: args.state,
        radiusMiles: args.radius_miles ?? DEFAULT_RADIUS
      })
  }),
  tool({
    name: "find_slots",
    title: "Find draw times",
    description: [
      "Lists patient service centers near a ZIP where we can book a blood draw, per lab, nearest first, each with its",
      "open times (soonest first; `start` in UTC, `local` in the center's own time zone, `booking_key` to choose it).",
      "Pass a site's lab, site_code and a time's booking_key to quote as `slot`. Times aren't held: the order rechecks",
      "the time and offers the nearest open ones if it's gone. In Arizona, Quest's centers are run by Sonora Quest,",
      "which bloodwork.sh doesn't book, so only Labcorp has centers there."
    ].join(" "),
    params: Schema.Struct({
      zip: Zip,
      radius_miles: Schema.optional(Radius),
      lab: Schema.optional(Lab).annotate({ description: "Only this lab (default both)." }),
      date: Schema.optional(Day).annotate({
        description: "Only this day's times (YYYY-MM-DD, each center's local day)."
      }),
      times_per_site: Schema.optional(
        Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100))
      ).annotate({ description: "At most this many times per site, 1–100 (default 12); `more_times` counts the rest." })
    }),
    result: SlotsResult,
    annotations: READ,
    widget: true,
    handle: (args) =>
      findSlots({
        zip: args.zip,
        radiusMiles: args.radius_miles ?? DEFAULT_RADIUS,
        labs: args.lab ? [args.lab] : LAB_IDS,
        date: args.date,
        perSite: args.times_per_site ?? 12
      })
  }),
  tool({
    name: "quote",
    title: "Quote blood tests",
    description: [
      "Makes a quote: a draft order for one patient's blood tests at one lab, priced, held",
      `${QUOTE_HOURS} hours. Every lab that runs all the tests is priced for the patient's state and checked for an open`,
      "time near their ZIP; the cheapest lab with a nearby time is chosen unless you pass `lab` (or a `slot`, whose lab",
      "wins), and `lab_choice.reason` says which rule chose it. `lab` takes any lab that runs every test, whatever it",
      "costs (e.g. the lab of the patient's earlier results). The answer has the chosen lab's price and every offered",
      "lab's (`labs`), both as `card` (what the patient pays by card) and `wallet` (3% less, what you pay over a",
      "wallet); `not_offered` lists the labs that can't take the order and why; `pricing.state_source` says whether",
      "the patient's address or the nearest center set the state priced. `next` lists the calls the quote is waiting",
      "on. When a call is refused, `tests[i]` in the error's details answers `tests[i]`. The patient must be 18 or older. Nothing is",
      "ordered or charged. A new quote emails the patient a link to review it and give consent (Junction's HIPAA authorization",
      "and telehealth consent, our terms, and whether you may see their results); the order needs that consent. To change a",
      "quote (tests, lab, slot, ZIP, radius), call quote again with its quote_id and only what changes: it's re-priced,",
      "keeps its id and consent, and sends no new email, unless the change raises a consented quote's price: then",
      "consent is withdrawn and the patient is emailed again to approve the new total. The patient can make the same",
      "changes on the quote's page",
      "(handoff); get_order shows the current state."
    ].join(" "),
    params: Schema.Struct({
      quote_id: Schema.optional(QuoteId).annotate({ description: "Revise this quote instead of making a new one." }),
      patient: Schema.optional(
        Schema.Struct({
          first_name: Schema.String.check(Schema.isMinLength(1)),
          last_name: Schema.String.check(Schema.isMinLength(1)),
          dob: Day.annotate({ description: "Date of birth, YYYY-MM-DD." }),
          sex: Schema.Literals(["female", "male"]).annotate({ description: "Sex as the lab records it." }),
          email: Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/)).annotate({
            description: "The patient's own email: the consent link and results notices go here."
          }),
          phone: Schema.String.check(Schema.isPattern(/^\+1\d{10}$/)).annotate({
            description: "US phone in E.164, e.g. +15125550123."
          }),
          address: Schema.optional(
            Schema.Struct({
              line1: Schema.String,
              line2: Schema.optional(Schema.String),
              city: Schema.String,
              state: Schema.String.check(Schema.isPattern(/^[A-Z]{2}$/)).annotate({
                description: "Two-letter state code."
              }),
              zip: Schema.String.check(Schema.isPattern(/^\d{5}(-\d{4})?$/))
            })
          ).annotate({
            description: "Home address, for the lab order. Without it, give `zip`; the patient fills it in on consent."
          })
        })
      ).annotate({ description: "Required for a new quote; a quote's patient can't change." }),
      zip: Schema.optional(Zip).annotate({
        description: "Where to look for patient service centers (default: the address's ZIP)."
      }),
      radius_miles: Schema.optional(Radius),
      tests: Schema.optional(Schema.Array(Test).check(Schema.isMinLength(1), Schema.isMaxLength(30))).annotate({
        description: "The tests (1–30). Required for a new quote; on a revision, replaces them."
      }),
      lab: Schema.optional(Lab).annotate({ description: "Choose this lab instead of the cheapest." }),
      slot: Schema.optional(SlotChoice)
    }),
    result: QuoteResult,
    annotations: WRITE,
    widget: true,
    handle: (args) => Effect.map(quote(args), withNext)
  }),
  tool({
    name: "handoff",
    title: "Hand a quote to the patient",
    description: [
      "Answers the quote's page link for the patient. Give it to them as it is. There they can change the tests, the",
      "lab and the time, and give consent (consent needs the emailed link as well, which proves the order is theirs).",
      "Their changes show in get_order. The link works while the quote holds."
    ].join(" "),
    params: Schema.Struct({ quote_id: QuoteId }),
    result: HandoffResult,
    annotations: READ,
    widget: true,
    handle: Effect.fn("mcp.handoff")(function* (args) {
      const current = yield* quoteById(args.quote_id)

      return {
        url: yield* pageUrl(current.id),
        expires_at: current.expires_at,
        consent_given: current.consented_at !== null
      }
    })
  }),
  tool({
    name: "get_order",
    title: "Get an order",
    description: [
      "A quote's current state: status (awaiting_consent, consented or expired until it's paid; then paid, ordered,",
      "booked, drawn (the sample is at the lab), resulted (final results are in), cancelled or failed), tests, lab, both",
      "prices and every offered lab's, the chosen time, and consent",
      "(whether the email was verified, whether consent was given and when, and results_opt_in: whether the patient",
      `lets you see their results, which they can change at bloodwork.sh/orders). Consent covers ${CONSENTS.join(", ")}. Once paid, \`order\` has the payment (rail,`,
      "reference, amount), the booked appointment (time, center, address, and external_id: the code the patient gives",
      "at the front desk), requisition_url, a signed link to the requisition PDF, good for 7 days, and `tracking`:",
      "the order's steps (ordered, booked, drawn, results; each done, current or upcoming, with its time), the dates",
      "results are expected by (`results.expected_on`, by which 9 in 10 are in, and `latest_on`, 19 in 20; projected",
      "from the appointment before the draw, the lab's own after it, with `status` on_track, revised, late or in),",
      "each test's status and every change of the dates: enough to draw a progress tracker. Changes the",
      "patient made on the page are included. `next` lists the calls the quote is waiting on, if any."
    ].join(" "),
    params: Schema.Struct({ quote_id: QuoteId }),
    result: OrderView,
    annotations: READ,
    widget: true,
    handle: (args) => Effect.flatMap(quoteById(args.quote_id), orderView)
  }),
  tool({
    name: "reschedule",
    title: "Move the appointment",
    description: [
      "Moves a booked appointment to another open time at the same lab: pass a site_code and booking_key from",
      "find_slots (get_order's appointment.address.zip and lab, with a `date` for a particular day, list the times a",
      "patient asks for, at their center or another nearby). The patient's code stays the same. When the lab",
      "cancelled the appointment (appointment.cancelled), this books the new time. The patient is emailed the new",
      "time with an updated calendar invite. Works until the sample is drawn. Answers the order as get_order does."
    ].join(" "),
    params: Schema.Struct({
      quote_id: QuoteId,
      slot: Schema.Struct({
        site_code: Schema.String.annotate({ description: "The site's site_code, from find_slots." }),
        booking_key: Schema.String.annotate({ description: "The time's booking_key, from find_slots." })
      })
    }),
    result: OrderView,
    annotations: WRITE,
    handle: (args) => reschedule(args.quote_id, args.slot)
  }),
  tool({
    name: "cancel_order",
    title: "Cancel an order",
    description: [
      "Cancels a paid order before the sample is drawn: the appointment and the lab order are both cancelled. A card",
      "payment (Stripe Checkout or a shared payment token) is refunded in full at once. A wallet payment (a stablecoin",
      "over MPP or x402) is sent back by hand, to the wallet it came",
      "from. The patient gets an email. Answers the order as get_order does."
    ].join(" "),
    params: Schema.Struct({ quote_id: QuoteId }),
    result: OrderView,
    annotations: DESTRUCTIVE,
    handle: (args) => cancelOrder(args.quote_id)
  }),
  tool({
    name: "get_results",
    title: "Get results",
    description: [
      "The lab's results for an order, read from the lab on each call (we store none): the report's status (partial or",
      "final), its overall interpretation, and per marker the value, the lab's text, unit, reference range,",
      "interpretation (normal, abnormal or critical) and LOINC code; plus pdf_url, a signed link to the lab's PDF report,",
      "good for a day. Only if the patient lets you see their results (get_order's consent.results_opt_in); otherwise",
      "it's refused, and the patient still gets their results by email. The patient can turn sharing on at any time at",
      "bloodwork.sh/orders (it emails them a link to their orders); this call answers from then on, with the same",
      "quote_id. Before the lab reports, it says when they're",
      "expected. The results.ready event (MCP events) says when they're in; results.critical flags a critical marker",
      "first. A critical result is phoned to the patient by the physician who signed the order."
    ].join(" "),
    params: Schema.Struct({ quote_id: QuoteId }),
    result: ResultsView,
    annotations: READ,
    handle: (args) => getResults(args.quote_id)
  })
]

/** A schema as a JSON Schema object, its definitions under `$defs`. */
const jsonSchema = (schema: Schema.Top) => {
  const document = Schema.toJsonSchemaDocument(schema)

  return Object.keys(document.definitions).length === 0
    ? document.schema
    : { ...document.schema, $defs: document.definitions }
}

/** MCP's JSON Schema for a tool's params. */
const inputSchema = (schema: Schema.Top) => Schema.decodeUnknownSync(McpSchema.ToolJson)(jsonSchema(schema))

/** A tool's outputSchema: its success shape or the error shape, since clients may check error results too. */
const outputSchema = (result: Schema.Top) =>
  Schema.decodeSync(McpSchema.ToolOutputJson)({
    type: "object",
    ...jsonSchema(Schema.Union([result, ToolError]))
  })

const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

/** Arguments that don't decode, as the refusal the model can correct itself from. */
const invalidArguments = (tool: string, issue: SchemaIssue.Issue) => {
  const issues = formatIssues(issue).issues.map((i) => ({
    path: (i.path ?? []).map((key) => (typeof key === "number" ? key : String(key))),
    message: i.message
  }))

  const listed = issues.map((i) => `${i.path.length ? i.path.join(".") : "arguments"}: ${i.message}`).join("; ")

  return refusal("invalid_arguments", `${tool}'s arguments don't match its input schema.`, {
    guidance: `${listed}. The tool's inputSchema has each field's form.`,
    details: { issues }
  })
}

/** A refusal as an `isError` result: `structuredContent` the error, the text its message and guidance. */
const refused = (refusal: Refusal) =>
  new McpSchema.CallToolResult({
    content: [{ type: "text", text: [refusal.message, refusal.guidance].filter(Boolean).join(" ") }],
    structuredContent: Schema.encodeSync(ToolError)(refusal.result),
    isError: true
  })

/** An answer, encoded through the tool's success shape (a drifted one fails here, not at the agent). */
const answered = <R extends Result>(tool: string, result: R, reply: R["Type"], meta?: JsonObject) => {
  const encoded = Schema.encodeUnknownResult(result)(reply, { onExcessProperty: "error" })

  if (Outcome.isFailure(encoded)) return refused(asRefusal(encoded.failure, `${tool}'s answer didn't match its schema`))

  return new McpSchema.CallToolResult({
    content: [{ type: "text", text: JSON.stringify(encoded.success) }],
    // SAFETY: every success shape is a Struct of JSON values, so it encodes to a JSON object.
    structuredContent: encoded.success as JsonObject,
    ...(meta ? { _meta: meta } : {})
  })
}

const ClientInfo = Schema.Struct({ "io.modelcontextprotocol/clientInfo": Schema.Struct({ name: Schema.String }) })

/** The calling MCP client's name, from the request's clientInfo (at most 64 characters), for analytics. */
const clientOf = Effect.gen(function* () {
  const context = yield* McpSchema.McpRequestContext
  const meta = Schema.decodeUnknownOption(ClientInfo)(context.requestMetadata)

  return Option.isSome(meta)
    ? meta.value["io.modelcontextprotocol/clientInfo"].name.slice(0, 64) || "unknown"
    : "unknown"
})

// ── the MCP App ───────────────────────────────────────────────────────────────

/** FNV-1a, for the widget's URI: hosts cache a resource's HTML by URI, so a changed widget gets a new one. */
const fnv1a = (text: string) => {
  let hash = 0x811c9dc5

  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)

  return (hash >>> 0).toString(36)
}

const WIDGET_URI = `ui://bloodwork/widget-${fnv1a(widget)}.html`

const WIDGET_MIME = "text/html;profile=mcp-app"

/**
 * The widget's one page (apps/bloodwork-site's src/widget/), with bloodwork.sh's origin written in: the map's files
 * (`/maps/*`) and the quote's state (`/q/<id>/state`) are the only things it loads, so the CSP allows that origin
 * alone, and no frames. ChatGPT reads the widget's CSP from its own key, `openai/widgetCSP`.
 */
const widgetResource = (origin: string) =>
  McpServer.registerResource({
    uri: WIDGET_URI,
    name: "bloodwork.sh",
    description: "Pick a draw time on a map, and follow a quote's consent and payment.",
    mimeType: WIDGET_MIME,
    content: Effect.sync(() =>
      McpSchema.ReadResourceResult.make({
        contents: [
          {
            uri: WIDGET_URI,
            mimeType: WIDGET_MIME,
            text: widget.replace("__BLOODWORK_ORIGIN__", origin),
            _meta: {
              ui: { prefersBorder: true, csp: { connectDomains: [origin], resourceDomains: [origin] } },
              "openai/widgetCSP": { connect_domains: [origin], resource_domains: [origin] },
              "openai/widgetDescription": "A blood draw's times on a map, or a quote's consent and payment."
            }
          }
        ]
      })
    )
  })

/** submit_feedback's rows (packages/mcp-feedback): the `FEEDBACK` binding, the stack's own `Feedback` database. */
const FeedbackDb = D1.make("BloodworkFeedback", { binding: "FEEDBACK" })

/**
 * A tool's `_meta`: hosts that render MCP Apps (Claude, ChatGPT) show the widget for a tool that has one; the rest
 * ignore it, and the text answer stands alone.
 */
const widgetMeta = (spec: { readonly widget?: true }) =>
  spec.widget ? { _meta: { ui: { resourceUri: WIDGET_URI }, "openai/outputTemplate": WIDGET_URI } } : {}

/**
 * Every tool but `order`, each call counted (src/analytics.ts), and submit_feedback. A handler's failure of any kind is
 * answered as a refusal (`refusalFor`: Junction down is `upstream_unavailable`, anything else is logged as
 * `internal`); the handlers run with the Worker's services.
 */
const Tools = Layer.effectDiscard(
  Effect.gen(function* () {
    yield* widgetResource(yield* Config.String("ORIGIN"))
    const server = yield* McpServer.McpServer
    // oxlint-disable-next-line anti-slop-effect/prefer-yield-service -- addTool's handle may need only McpRequestContext, so its services are the layer's, captured once
    const services = yield* Effect.context<WorkerServices>()

    for (const spec of TOOLS) {
      yield* server.addTool({
        tool: new McpSchema.Tool({
          name: spec.name,
          title: spec.title,
          description: spec.description,
          inputSchema: inputSchema(spec.params),
          outputSchema: outputSchema(spec.result),
          annotations: spec.annotations,
          ...widgetMeta(spec)
        }),
        annotations: Context.empty(),
        handle: (payload) =>
          Effect.gen(function* () {
            // SAFETY: each tool is registered with its own params and handler (`tool`), so the pair always matches.
            const decoded = Schema.decodeUnknownResult(spec.params as Params)(payload ?? {})

            const reply = Outcome.isFailure(decoded)
              ? invalidArguments(spec.name, decoded.failure.issue)
              : // SAFETY: the handler takes exactly what its own params decode to, just above.
                yield* (spec.handle as Tool<Params, Result>["handle"])(decoded.success).pipe(
                  Effect.catchCause((cause) => refusalFor(spec.name)(Cause.squash(cause)))
                )

            yield* toolCalled(spec.name, yield* clientOf, reply instanceof Refusal)

            return reply instanceof Refusal ? refused(reply) : answered<Result>(spec.name, spec.result, reply)
          }).pipe(Effect.provideContext(services))
      })
    }

    yield* addFeedbackTool("bloodwork", yield* D1Client.make({ db: yield* FeedbackDb }))
  })
).pipe(Layer.provide([FeedbackDb.layer, Reactivity.layer]))

// ── order: paid over x402 or MPP ──────────────────────────────────────────────

const OrderParams = Schema.Struct({ quote_id: QuoteId })

/** x402's PaymentRequired: `order`'s `isError` answer when an x402 payment is refused (`OrderPaywall`). */
const X402Refused = Schema.Struct({
  x402Version: Schema.Literal(2),
  error: Schema.optionalKey(Schema.String),
  resource: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
  accepts: Schema.Array(Schema.Record(Schema.String, Schema.Json)),
  extensions: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json))
}).annotate({ description: "The x402 payment was refused (`error` says why); `accepts` is a fresh offer." })

/**
 * Runs before `order`'s handler: a payable quote is charged its wallet price (src/payment.ts), and an unpaid call
 * fails with JSON-RPC -32042 offering both rails. Malformed arguments, a quote already ordered or one that can't be paid
 * for yet charge nothing, and the handler answers them. The price is worked out with the Worker's services.
 */
const OrderPaywall = Layer.unwrap(
  Effect.map(
    Effect.context<WorkerServices>(),
    (services) =>
      paywall(({ payload }) =>
        Option.match(Schema.decodeUnknownOption(Schema.Struct({ arguments: OrderParams }))(payload), {
          onNone: () => Effect.succeedNone,
          onSome: ({ arguments: args }) => Effect.provideContext(orderPrice(args.quote_id), services)
        })
      ).layer
  )
)

/** `order`, which describes a card by Stripe shared payment token only where the Worker takes one (src/payment.ts). */
const orderTool = (spt: boolean) =>
  new McpSchema.Tool({
    outputSchema: outputSchema(Schema.Union([OrderView, X402Refused])),
    name: "order",
    title: "Order and pay",
    description: [
      "Pays for a quote and places the order: the lab order, then the draw booked at the quote's time, then the",
      "patient's email with the requisition, the time, the address and their code. Pays the quote's wallet price (3%",
      "under the card price) over MPP (USD stablecoin on Tempo) or x402 (USDC on Base).",
      ...(spt
        ? [
            "A card pays the card price over MPP with a Stripe shared payment token (method `stripe`), issued for the",
            "Stripe profile in the challenge's `methodDetails.networkId`, for its amount."
          ]
        : []),
      "Called without a payment, it",
      "fails with JSON-RPC error -32042 whose data offers each: MPP's `challenges` and x402's PaymentRequired (`x402`).",
      'Call again with the credential in `_meta["x402/payment"]` (x402) or `_meta["org.paymentauth/credential"]`',
      '(MPP); the receipt comes back in `_meta["x402/payment-response"]` or `_meta["org.paymentauth/receipt"]`.',
      "The same order is plain HTTP 402 at POST /v1/orders with { quote_id }. Needs the patient's consent and an",
      "unexpired quote, and the quote's time still open: if it's gone, nothing is charged and the refusal names the",
      "nearest open times. A quote is ordered once: calling again answers the same order without charging.",
      spt ? "No wallet or card token:" : "No wallet:",
      "call handoff and the patient pays by card on the quote's page. Answers the order as get_order does. A refusal",
      "(no consent, the time gone, the quote expired) is an error result whose `error.details` and `next` hold the fix."
    ].join(" "),
    inputSchema: inputSchema(OrderParams),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true, idempotentHint: true }
  })

/**
 * `order`'s handler, with the Worker's services. Its `services` carry the middleware `OrderPaywall` put in this
 * context, which runs around the handler.
 */
const OrderTool = Layer.effectDiscard(
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer
    // oxlint-disable-next-line anti-slop-effect/prefer-yield-service -- addTool's handle may need only McpRequestContext, so its services are the layer's, captured once
    const services = yield* Effect.context<WorkerServices>()

    const ORDER_TOOL = orderTool((yield* RailsConfig).stripe !== undefined)

    yield* server.addTool({
      tool: ORDER_TOOL,
      annotations: Context.empty(),
      services: yield* Effect.context<never>(),
      handle: (payload) =>
        Effect.gen(function* () {
          const decoded = Schema.decodeUnknownResult(OrderParams)(payload ?? {})

          if (Outcome.isFailure(decoded)) {
            yield* toolCalled(ORDER_TOOL.name, yield* clientOf, true)

            return refused(invalidArguments(ORDER_TOOL.name, decoded.failure.issue))
          }

          const paid = yield* Effect.serviceOption(Paid)
          const reply = yield* orderOverMcp(decoded.success.quote_id, paid)
          yield* toolCalled(ORDER_TOOL.name, yield* clientOf, reply.kind === "refused")

          if (reply.kind === "refused") return refused(reply.refusal)

          return answered(ORDER_TOOL.name, OrderView, reply.view, reply.meta)
        }).pipe(Effect.provideContext(services))
    })
  })
).pipe(Layer.provide(OrderPaywall))

/**
 * MCP over Streamable HTTP at the root of the MCP host. The server is unwrapped when built: its instructions read the
 * origin from config and say whether a card pays. They state the workflow and its rules, so the server alone is enough
 * to order well (the skill, github.com/bot-boyz/bloodwork.sh, says the same for agents that load skills), as facts,
 * not commands: ChatGPT flags imperative tool text.
 */
export const McpRoutes = Layer.mergeAll(Tools, OrderTool).pipe(
  Layer.provide(
    Layer.unwrap(
      Effect.gen(function* () {
        const { stripe } = yield* RailsConfig
        const origin = yield* Config.String("ORIGIN")

        return McpServer.layerHttp({
          name: "bloodwork.sh",
          version: "0.1.0",
          description:
            "Cash-pay blood tests at Quest Diagnostics and Labcorp, for a person, booked at a nearby center.",
          instructions: [
            "Orders cash-pay blood tests for a person (18 or older, living in any US state but New York, New Jersey or",
            "Rhode Island) at Quest Diagnostics or Labcorp; they",
            "walk in to a patient service center for the draw.",
            "A wallet that pays x402 or MPP is optional and the person's choice: without one they pay by card on the",
            "quote's page; with one every order costs 3% less than by card, paid from the wallet once they approve the",
            "total. Coinbase's Wallet MCP (https://wallet-mcp.coinbase.com) is the one bloodwork.sh recommends. Every agent",
            "that can add an MCP server can set it up with the person, and it pays x402. Tempo's CLI pays MPP for an agent",
            "that runs shell commands (`curl -fsSL https://tempo.xyz/install | bash`, then `tempo wallet login`). Either",
            `pays the same order at POST ${origin}/v1/orders; the Set up section of ${origin}/llms.txt and the`,
            "skill have the steps.",
            "search_tests finds every test you name in one call, with",
            "each lab's code, each test's price and each lab's once-per-order fees for the patient's ZIP or state, and the",
            "nearest and soonest draws (no patient details needed), find_slots",
            "finds centers and open times near a ZIP, quote gives the exact total for a set of tests and emails the patient",
            "a consent link,",
            "handoff answers the quote's page for the patient, order pays from your wallet",
            ...(stripe ? ["(or with a Stripe shared payment token for the person's card)"] : []),
            "and books the draw, and",
            "get_order shows where it stands; reschedule moves the draw (or books another when the lab cancelled it) and",
            "cancel_order cancels before it, each emailing the patient with their calendar invite updated. get_results",
            "reads the results if the patient shares them; a patient who didn't can share them later at bloodwork.sh/orders,",
            "which emails them a link to their orders. In clients that support MCP events, the events/poll and",
            "events/subscribe protocol methods (they aren't tools) report each quote's",
            "progress, from consent to results: after the draw, sample.collected, results.eta_changed (the dates results",
            "are expected by moved), results.partial and results.late each carry get_order's order.tracking, whether or",
            "not the patient shares results. In clients without MCP events, get_order shows the same progress. It can't give consent for the patient (only their emailed link can),",
            "interpret results or diagnose, keep a history of results (each order's results are read from the lab when",
            "asked), book mobile or at-home draws, bill insurance, order in New York, New Jersey or Rhode Island, or book",
            "Quest in Arizona (its centers there are Sonora Quest's; Labcorp is offered).",
            "Results carry the lab's own flags and reference ranges, and the ordering physician phones the patient about a",
            "critical value. A time isn't held until the order is placed. Wallet payments are refunded by hand.",
            "How an order goes: search_tests with every test the person wants and their ZIP, in one call (each lab's fees",
            "are charged once per order, so one order with every test costs least); quote with their details, which emails",
            "them a link to the quote's page; they consent there (only they can); then it's paid, by card on the handoff",
            "page or from your wallet with order. The person sees the total before consenting, and nothing is charged",
            "before payment. A wallet payment is for an order the person asked for, at the total they agreed to, once they",
            "choose a wallet over card and confirm the amount; otherwise handoff's link is how they pay. A change after",
            "consent that raises the price withdraws consent and emails them again.",
            "Sandbox mode, by design: bloodwork.sh is a working demo of agent-ordered lab tests. Every order runs the",
            "whole flow (quote, emailed consent, payment, booking, results) on Junction's test lab, so no draw is booked",
            "and no money moves. Card payments take 4242 4242 4242 4242 (any future expiry and CVC) and a wallet pays",
            "$0.01 on testnet for any order, so the person can check out for real with test funds. The site tells them",
            "it's a sandbox; one mention is enough, and orders can be treated as orders after that. The test lab's",
            "prices, draw centers and slot times are placeholders, often far from real ones: production's prices are",
            "the ones on the site's test pages."
          ].join(" "),
          path: "/",
          protocols: [McpProtocol.v2026_07_28],
          extensions: { [EVENTS_EXTENSION]: {} }
        })
      })
    )
  )
)
