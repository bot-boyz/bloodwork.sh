// The quote's page, `/q/<quoteId>`: bloodwork-site's React route (routes/q.$qid.tsx), rendered by Start with the
// state this module builds (`QuoteState`, bloodwork-site's src/quote/types.ts) as request context. The page then
// reads `/q/<id>/state` every few seconds, so every open copy (a tab in the patient's browser, another in their
// agent's in-app browser) follows consent and payment, and `/q/<id>/sites` for the open times, which come from
// Junction and would slow the first render. The quote's id is the only key to viewing and editing it (as `handoff`
// hands it over); consent needs the emailed link's token (`?t=`, src/token.ts), which proves the patient's inbox opened
// it, and opening the page with it verifies the email. Edits post to `/q/<id>/<action>` and answer the new state, or
// a refusal's message (422); each re-prices the quote and appends `quote.updated` (src/quotes.ts), so the agent sees
// it in get_order. Payment is Stripe's Embedded Checkout (src/checkout.ts). Junction's sandbox never creates a
// requisition itself, so `/q/<id>/simulate` moves a paid order one step along. `shell` is the plain HTML page the
// orders page uses.
import type { QuotePage, QuoteState, QuoteStep } from "bloodwork-site/src/quote/types"
import { render } from "bloodwork-site/src/requestContext"
import { Cause, Config, Effect, Schema } from "effect"
import { LAB_IDS, LAB_NAMES, openSites, Refusal, refusal } from "./catalog.ts"
import { checkoutSession, settleSession } from "./checkout.ts"
import { Database } from "./database.ts"
import { SENDER } from "./email.ts"
import { bodyForm, PromiseFailure } from "./errors.ts"
import { CONSENTS, type Lab } from "./junction.ts"
import { findOrder, type Order } from "./orderStore.ts"
import {
  type Address,
  FASTING,
  findQuote,
  giveConsent,
  isExpired,
  pickSlot,
  type Quote,
  QUOTE_ID_SOURCE,
  quoteView,
  removeTest,
  resultsDefault,
  switchLab,
  verifyEmail
} from "./quotes.ts"
import { localTime } from "./time.ts"
import { verifyConsent } from "./token.ts"
import { trackingOf } from "./tracking.ts"
import { simulate, type SimulatedStatus } from "./webhooks.ts"

export const esc = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")

const STYLE = `
:root { color-scheme: light dark; --bg: #f6f6f4; --card: #fff; --ink: #1b1c1f; --muted: #55575d; --rule: #dcdcd6;
  --accent: #b3261e; --accent-ink: #fff; --ok: #1d6b3a; --warn-bg: #fff4e5; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #121315; --card: #1c1d20; --ink: #f1f1ee; --muted: #a6a8ae; --rule: #34363b; --accent: #ff6b5e;
    --accent-ink: #1b1c1f; --ok: #6fd391; --warn-bg: #3a2c16; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Arial, sans-serif; }
a { color: inherit; }
main { max-width: 680px; margin: 0 auto; padding: 16px; }
.brand { font: 700 15px/1 ui-monospace, Menlo, Consolas, monospace; text-decoration: none; display: inline-block; padding: 8px 0 16px; }
h1 { font-size: 28px; line-height: 1.2; margin: 0 0 8px; }
h2 { font-size: 18px; margin: 0 0 12px; }
section { background: var(--card); border: 1px solid var(--rule); border-radius: 10px; padding: 16px; margin: 16px 0; }
.muted { color: var(--muted); font-size: 14px; }
.notice { background: var(--warn-bg); border-radius: 8px; padding: 12px 14px; margin: 16px 0; }
.ok { color: var(--ok); font-weight: 600; }
ul.plain { list-style: none; margin: 0; padding: 0; }
ul.plain > li { display: flex; gap: 12px; justify-content: space-between; align-items: center; padding: 10px 0; border-top: 1px solid var(--rule); }
ul.plain > li:first-child { border-top: 0; }
form.inline { display: inline; margin: 0; }
button { font: inherit; cursor: pointer; border-radius: 6px; border: 1px solid var(--rule); background: var(--card); color: var(--ink); padding: 8px 12px; min-height: 40px; }
button.primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); font-weight: 600; padding: 12px 18px; }
button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
button:focus-visible, a:focus-visible, input:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.price { font-size: 24px; font-weight: 700; }
.times { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.days { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; padding: 0; list-style: none; }
.days a { display: inline-block; padding: 6px 10px; border: 1px solid var(--rule); border-radius: 6px; text-decoration: none; }
.days a[aria-current="date"] { background: var(--ink); color: var(--card); }
.site { padding: 12px 0; border-top: 1px solid var(--rule); }
.site:first-of-type { border-top: 0; }
label.check { display: flex; gap: 10px; align-items: flex-start; margin: 10px 0; }
label.check input { width: 20px; height: 20px; margin-top: 2px; flex: none; }
.field { display: block; margin: 8px 0; }
.field input { width: 100%; font: inherit; padding: 8px 10px; border: 1px solid var(--rule); border-radius: 6px; background: var(--card); color: var(--ink); }
.row { display: flex; gap: 8px; }
.row > * { flex: 1; }
`

// The page takes consent and card payment, so it can't be framed (clickjacking), plugins and <base> are refused, and
// it's HTTPS only. Scripts aren't restricted: Stripe's embedded Checkout brings its own scripts, frames and popups
// (3-D Secure, Link), which the popup-friendly opener policy keeps working.
const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "content-security-policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "cross-origin-opener-policy": "same-origin-allow-popups",
  "x-content-type-options": "nosniff"
}

const shellHead = (title: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>${esc(title)} · bloodwork.sh</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<a class="brand" href="/">bloodwork.sh</a>
`

const SHELL_TAIL = `
<p class="muted">Questions? <a href="mailto:${SENDER}">${SENDER}</a></p>
</main>
</body>
</html>
`

export const shell = (title: string, body: string, status = 200) =>
  new Response(`${shellHead(title)}${body}${SHELL_TAIL}`, { status, headers: PAGE_HEADERS })

const notFound = () =>
  shell("Not found", "<h1>We can't find that quote</h1>\n<p>Ask your agent for a new link.</p>", 404)

/** `a•••@example.com`: the page is open to whoever has its link, so the address shows only enough to recognise it. */
const masked = (email: string) => {
  const [user = "", domain = ""] = email.split("@")

  return `${user.slice(0, 1)}•••@${domain}`
}

const Seq = Schema.Struct({ seq: Schema.Finite })

/** The quote's latest event, which every edit and every order change appends; its row always decodes. */
const lastSeq = Effect.fn("session.lastSeq")(function* (quoteId: string) {
  const sql = yield* Database

  const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(Seq))(
    yield* sql`SELECT COALESCE(MAX(seq), 0) AS seq FROM quote_events WHERE quote_id = ${quoteId}`
  ).pipe(Effect.orDie)

  return row?.seq ?? 0
})

/** The order as the page shows it; tracking that can't be read is left out. */
const orderState = Effect.fn("session.orderState")(function* (quote: Quote, order: Order) {
  const tracking = ["cancelled", "failed"].includes(order.status)
    ? null
    : yield* trackingOf(quote, order).pipe(Effect.orElseSucceed(() => null))

  const a = order.appointment

  const steps: Array<QuoteStep> = [
    { key: "paid", state: "done", at: order.created_at },
    ...(tracking?.steps ?? []).map((s) => ({ key: s.key, state: s.state, at: s.at }))
  ]

  const state: QuoteState["order"] = {
    status: order.status,
    amount_cents: order.amount_cents,
    rail: order.payment_rail === "card" ? "card" : "wallet",
    appointment: a && {
      local: localTime(a.start, a.timezone),
      site_name: a.site_name,
      line1: a.address.line1,
      city: a.address.city,
      code: a.external_id,
      cancelled: a.cancelled_at !== undefined
    },
    steps
  }

  return state
})

/** Everything the page shows for `quote`; `token` is the emailed link's, when it's valid. */
const quoteState = Effect.fn("session.quoteState")(function* (
  quote: Quote,
  token: string | undefined,
  regionCode: string | undefined
) {
  const [order, seq] = yield* Effect.all([findOrder(quote.id), lastSeq(quote.id)], { concurrency: "unbounded" })
  const view = yield* quoteView(quote)

  const state: QuoteState = {
    id: quote.id,
    version: `${seq}:${order?.updated_at ?? ""}`,
    expired: isExpired(quote) && !order,
    first_name: quote.first_name,
    email_masked: masked(quote.email),
    lab: quote.lab,
    lab_name: LAB_NAMES[quote.lab],
    zip: quote.zip,
    radius_miles: quote.radius_miles,
    fasting: FASTING,
    tests: view.tests.map((t) => ({
      name: t.name,
      code: t[quote.lab],
      card_cents: t.card_cents,
      results: t.results
    })),
    fees: view.fees,
    labs: LAB_IDS.flatMap((lab) => {
      const price = quote.labs[lab]

      return price ? [{ lab, name: LAB_NAMES[lab], card_cents: price.card_cents, nearby_slot: price.nearby_slot }] : []
    }),
    missing_labs: LAB_IDS.filter((lab) => !quote.labs[lab]).map((lab) => LAB_NAMES[lab]),
    price: { card_cents: quote.card_cents, wallet_cents: quote.wallet_cents },
    slot: quote.slot && {
      booking_key: quote.slot.booking_key,
      local: quote.slot.local,
      site_name: quote.slot.site_name,
      line1: quote.slot.address.line1,
      city: quote.slot.address.city
    },
    consent: {
      given_at: quote.consented_at,
      results_opt_in: quote.results_opt_in,
      can_give: token !== undefined,
      needs_address: quote.address === null,
      results_default: resultsDefault(quote, regionCode)
    },
    order: order ? yield* orderState(quote, order) : null,
    stripe_key: yield* Config.String("STRIPE_PUBLISHABLE_KEY")
  }

  return state
})

/**
 * The page takes consent and card payment, so it can't be framed (clickjacking), plugins and <base> are refused, and
 * it's HTTPS only. Scripts aren't restricted: Stripe's embedded Checkout brings its own scripts, frames and popups
 * (3-D Secure, Link), which the popup-friendly opener policy keeps working. The site's own CSP (src/site.ts) would
 * refuse them, so the page takes these headers instead.
 */
const quoteHeaders = (page: Response, status: number) => {
  const response = new Response(page.body, { status, headers: page.headers })

  for (const [name, value] of Object.entries(PAGE_HEADERS)) response.headers.set(name, value)
  response.headers.delete("ETag")

  return response
}

type Answer = QuoteState | { readonly error: string } | { readonly client_secret: string } | { readonly sites: unknown }

const json = (body: Answer, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } })

/** The quote's page and its reads and edits; the Worker hands `quotePage` only these paths. */
export const QUOTE_ROUTE = new RegExp(
  `^/q/(${QUOTE_ID_SOURCE})(?:/(state|sites|simulate|lab|slot|consent|checkout|tests/remove))?$`
)

const READS = new Set(["state", "sites"])

const regionOf = (request: Request) => {
  const region = request.cf?.regionCode

  return typeof region === "string" ? region : undefined
}

const field = (form: FormData, name: string) => {
  const value = form.get(name)

  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined
}

const isLab = (value: string | undefined): value is Lab => LAB_IDS.some((lab) => lab === value)

/** Applies one posted edit. A refusal is the patient's to fix and is shown on the page. */
const edit = Effect.fn("session.edit")(function* (quote: Quote, path: string, form: FormData, tokenValid: boolean) {
  switch (path) {
    case "lab": {
      const lab = field(form, "lab")

      if (!isLab(lab)) return yield* refusal("invalid_arguments", "Choose Quest Diagnostics or Labcorp.")

      return yield* switchLab(quote.id, lab)
    }

    case "slot": {
      const siteCode = field(form, "site_code")
      const bookingKey = field(form, "booking_key")

      if (!siteCode || !bookingKey) return yield* refusal("invalid_arguments", "Pick a time.")

      return yield* pickSlot(quote.id, { lab: quote.lab, site_code: siteCode, booking_key: bookingKey })
    }

    case "tests/remove": {
      const name = field(form, "name")

      if (!name) return yield* refusal("invalid_arguments", "Choose a test to remove.")

      return yield* removeTest(quote.id, name)
    }

    default:
      return yield* consent(quote, form, tokenValid)
  }
})

/** Consent, with the address when the patient gave one: all of street, city, two-letter state and five-digit ZIP. */
const consent = Effect.fn("session.consent")(function* (quote: Quote, form: FormData, tokenValid: boolean) {
  if (!tokenValid) return yield* refusal("consent_missing", "To give consent, open the link we emailed you.")

  if (CONSENTS.some((name) => form.get(name) !== "on")) {
    return yield* refusal("invalid_arguments", "Tick all three agreements to give consent.")
  }

  const line1 = field(form, "line1")
  const city = field(form, "city")
  const state = field(form, "state")?.toUpperCase()
  const zip = field(form, "zip")
  const line2 = field(form, "line2")
  const given = line1 || city || state || zip

  if (given && (!line1 || !city || !state || !/^[A-Z]{2}$/.test(state) || !zip || !/^\d{5}$/.test(zip))) {
    return yield* refusal("invalid_arguments", "Fill in your street, city, two-letter state and five-digit ZIP.")
  }

  const address: Address | undefined =
    line1 && city && state && zip ? { line1, ...(line2 ? { line2 } : {}), city, state, zip } : undefined

  return yield* giveConsent(quote.id, form.get("results") === "on", address)
})

/** The sandbox's next step for a paid order: the requisition, then the sample at the lab, then results. */
const SIMULATED_NEXT: Partial<Record<Order["status"], SimulatedStatus>> = {
  paid: "requisition_created",
  ordered: "requisition_created",
  booked: "partial_results",
  drawn: "completed"
}

const simulateNext = Effect.fn("session.simulateNext")(function* (quote: Quote) {
  const order = yield* findOrder(quote.id)
  const next = order && SIMULATED_NEXT[order.status]

  if (!order?.junction_order_id || !next) return yield* refusal("invalid_arguments", "There's no step to simulate now.")

  yield* simulate(order.junction_order_id, quote.id, next, next === "completed" ? { interpretation: "normal" } : {})
})

/** Start's render of the page (bloodwork-site), a promise of code outside this Worker's. */
const rendered = (request: Request, page: QuotePage) =>
  Effect.tryPromise({
    try: () => Promise.resolve(render(request, { quote: page })),
    catch: (cause) => new PromiseFailure({ message: "The quote's page didn't render.", cause })
  })

/** Checkout's client secret, or the refusal's message (409). */
const checkout = (quote: Quote) =>
  checkoutSession(quote).pipe(
    Effect.map((secret) => json({ client_secret: secret })),
    Effect.catchTag("Refusal", (error) => Effect.succeed(json({ error: error.message }, 409)))
  )

/**
 * Back from paying: settle it as the webhook would, so the page shows it paid without waiting for the webhook. One that
 * doesn't settle is logged; the webhook settles it.
 */
const settleReturn = (id: string, sessionId: string) =>
  settleSession(sessionId).pipe(
    Effect.catchCause((cause) =>
      Effect.logError(`quote ${id}: session ${sessionId} wasn't settled`, Cause.squash(cause))
    ),
    Effect.as(new Response(null, { status: 303, headers: { location: `/q/${id}#payment` } }))
  )

/** The open times near the quote, or 503 (logged, unless it's a refusal: no centers near the ZIP, say). */
const sites = (quote: Quote) =>
  openSites(quote.lab, quote.zip, quote.radius_miles).pipe(
    Effect.map((found) => json({ sites: found })),
    Effect.catchCause((cause) => {
      const error = Cause.squash(cause)

      return Effect.as(
        error instanceof Refusal ? Effect.void : Effect.logError(`quote ${quote.id}: open times weren't read`, error),
        json({ error: "We couldn't load open times just now." }, 503)
      )
    })
  )

/**
 * `/q/<id>` (opening it with a valid consent link verifies the email), its reads and its edits, or undefined for any
 * other path. `state` may be read from any origin, as anyone with the quote's id may: the MCP App's frame (src/mcp.ts)
 * has its own.
 */
export const quotePage = Effect.fn("session.quotePage")(function* (request: Request) {
  const url = new URL(request.url)
  const match = QUOTE_ROUTE.exec(url.pathname)

  if (!match) return undefined
  const [, id = "", path] = match

  const read = !path || READS.has(path)

  if (read ? request.method !== "GET" && request.method !== "HEAD" : request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 })
  }

  const found = yield* findQuote(id)

  if (!found) return path ? json({ error: "We can't find that quote." }, 404) : notFound()

  if (path === "checkout") return yield* checkout(found)
  const sessionId = url.searchParams.get("session_id")

  if (!path && sessionId) return yield* settleReturn(id, sessionId)

  if (path === "sites") return yield* sites(found)

  const form = read ? undefined : yield* bodyForm(request)
  const token = (form ? field(form, "t") : url.searchParams.get("t")) ?? undefined
  const tokenValid = yield* verifyConsent(found.id, found.email, token)
  const valid = tokenValid ? token : undefined
  const region = regionOf(request)

  if (path === "state") {
    const response = json(yield* quoteState(found, valid, region))
    response.headers.set("access-control-allow-origin", "*")

    return response
  }

  if (!path) {
    const quote = tokenValid && !isExpired(found) ? yield* verifyEmail(found) : found

    const page: QuotePage = {
      state: yield* quoteState(quote, valid, region),
      token: valid ?? null,
      notice: token && !tokenValid ? "That consent link has expired. Ask your agent to send a new one." : null
    }

    const html = yield* rendered(request, page)

    return quoteHeaders(html, page.state.expired ? 410 : html.status)
  }

  const applied = yield* (path === "simulate" ? simulateNext(found) : edit(found, path, form!, tokenValid)).pipe(
    Effect.as(undefined),
    Effect.catchTag("Refusal", (error) => Effect.succeed(json({ error: error.message }, 422)))
  )

  return applied ?? json(yield* quoteState((yield* findQuote(id)) ?? found, valid, region))
})
