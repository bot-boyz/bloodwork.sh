// The patient's own orders page, `/orders` on the site, account-free: a form takes an email and always answers the
// same page, so it never says whether we know the address. When the email has a verified quote (its consent link was
// opened) whose contact details we still hold, the newest such quote's address is emailed a link signed for the
// email's hash (src/token.ts, an hour long). Requests are counted per email hash and per client address (D1
// `order_link_requests`, migrations/0006): 3 links an hour per email, 20 requests an hour per address.
//
// The link lists the email's orders and live quotes, newest first: tests, lab, draw time, status, price paid and the
// quote id. Each consented quote has a switch for the same flag the consent checkbox sets (`results_opt_in`), so the
// agent's get_results and results events work with the quote id, and a prompt to give the agent. "Download my data"
// answers everything we hold for the email as JSON (`/orders/export`): its quotes, orders, consents with their times,
// and each resulted order's results, read from Junction then and never stored.
// Quotes are matched by `email_hash` (src/emailHash.ts: the normalized email), and only verified ones, so a quote an
// agent made with someone else's address never shows its data to that address.
import { Clock, Config, Effect, Schema } from "effect"
import { background } from "./background.ts"
import { LAB_NAMES, money } from "./catalog.ts"
import { Database } from "./database.ts"
import { sendOrdersEmail } from "./email.ts"
import { emailHash, hmac } from "./emailHash.ts"
import { bodyForm } from "./errors.ts"
import { findOrder, type Order } from "./orderStore.ts"
import { isExpired, type Quote, quotesByEmailHash, setResultsSharing, statusOf } from "./quotes.ts"
import { reportView, resultsOf } from "./results.ts"
import { esc, shell } from "./session.ts"
import { localTime } from "./time.ts"
import { expiryOf, signOrders, verifyOrders } from "./token.ts"
import { type Tracking, trackingOf } from "./tracking.ts"

const HOUR = 60 * 60_000

/** Requests allowed per hour: links per email hash, and requests per client address. */
const LIMITS = { email: 3, ip: 20 }

/** The orders page's link for the email whose hash is `hash`: an hour long, unless `ttlSeconds` says otherwise. */
export const ordersLink = Effect.fn("ordersPage.ordersLink")(function* (hash: string, ttlSeconds?: number) {
  return `${yield* Config.String("ORIGIN")}/orders?h=${hash}&t=${yield* signOrders(hash, ttlSeconds)}`
})

const Count = Schema.Struct({ count: Schema.Finite })

const Held = Schema.Struct({ email: Schema.String })

/** Counts one request under `key` in its hour; answers whether it's within `max`. Its row always decodes. */
const counted = Effect.fn("ordersPage.counted")(function* (key: string, max: number, now: number) {
  const sql = yield* Database
  const start = new Date(now).toISOString()
  const hourAgo = new Date(now - HOUR).toISOString()

  const [row] = yield* Schema.decodeUnknownEffect(Schema.Array(Count))(
    yield* sql`INSERT INTO order_link_requests (key, window_start, count) VALUES (${key}, ${start}, 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN window_start < ${hourAgo} THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN window_start < ${hourAgo} THEN ${start} ELSE window_start END
     RETURNING count`
  ).pipe(Effect.orDie)

  return (row?.count ?? 0) <= max
})

/** Emails the orders page's link for `email`, if it's within the limits and we hold a verified quote for it. */
const requestLink = Effect.fn("ordersPage.requestLink")(function* (email: string, ip: string) {
  const now = yield* Clock.currentTimeMillis
  const hash = yield* emailHash(email)
  const sql = yield* Database

  yield* sql`DELETE FROM order_link_requests WHERE window_start < ${new Date(now - 24 * HOUR).toISOString()}`
  const ipKey = `ip:${yield* hmac(`ip:${ip}`)}`

  const [byEmail, byIp] = yield* Effect.all(
    [counted(`email:${hash}`, LIMITS.email, now), counted(ipKey, LIMITS.ip, now)],
    { concurrency: "unbounded" }
  )

  if (!byEmail || !byIp) {
    yield* Effect.log(`orders link: rate-limited (${byEmail ? "address" : "email"})`)

    return
  }

  const [held] = yield* Schema.decodeUnknownEffect(Schema.Array(Held))(
    yield* sql`SELECT email FROM quotes WHERE email_hash = ${hash} AND email_verified_at IS NOT NULL AND contact_deleted_at IS NULL
     ORDER BY created_at DESC LIMIT 1`
  ).pipe(Effect.orDie)

  if (held) yield* sendOrdersEmail(held.email, yield* ordersLink(hash))
})

// ── pages ─────────────────────────────────────────────────────────────────────

const STYLE = `<style>
dl.facts { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 0 0 12px; }
dl.facts dt { color: var(--muted); }
dl.facts dd { margin: 0; overflow-wrap: anywhere; }
code { font: 14px/1.4 ui-monospace, Menlo, Consolas, monospace; }
code.copy { display: block; user-select: all; background: var(--bg); border: 1px solid var(--rule); border-radius: 6px; padding: 8px 10px; overflow-wrap: anywhere; }
.switch { display: flex; gap: 12px; align-items: center; }
button[role="switch"] { min-width: 64px; font-weight: 600; }
button[role="switch"][aria-checked="true"] { background: var(--ok); color: var(--card); border-color: var(--ok); }
a.button { display: inline-block; border-radius: 6px; padding: 12px 18px; background: var(--accent); color: var(--accent-ink); font-weight: 600; text-decoration: none; }
</style>`

const askForm = (notice = "") => `<form method="post" action="/orders">
${notice}
<label class="field">Email <input type="email" name="email" autocomplete="email" required maxlength="254"></label>
<button class="primary" type="submit">Email me a link</button>
</form>`

const formPage = (notice?: string, status = 200) =>
  shell(
    "Your orders",
    `<h1>Your orders</h1>
<p>Enter the email your blood tests were ordered with. We email you a link to your orders, which works for an hour. There, you can let your agent see your results, and download everything we hold for you.</p>
<section aria-labelledby="ask"><h2 id="ask">Get a link</h2>${askForm(notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : "")}</section>`,
    status
  )

const sentPage = () =>
  shell(
    "Check your email",
    `<h1>Check your email</h1>
<p>If we have orders for that email, a link to them is on its way. It works for an hour.</p>
<p class="muted">Nothing arrived? Check the address you used when you gave consent, or <a href="/orders">try again</a> in a few minutes.</p>`
  )

const expiredPage = () =>
  shell(
    "Link expired",
    `<h1>This link has expired</h1>
<p>Links to your orders work for an hour. Ask for a new one:</p>
<section aria-labelledby="ask"><h2 id="ask">Get a link</h2>${askForm()}</section>`,
    403
  )

interface Listed {
  readonly quote: Quote
  readonly order: Order | undefined
  readonly tracking: Tracking | null
}

/** The email's verified quotes with their orders, newest first. */
const listed = Effect.fn("ordersPage.listed")(function* (hash: string) {
  return yield* Effect.forEach(
    yield* quotesByEmailHash(hash),
    (quote) =>
      Effect.gen(function* () {
        const order = yield* findOrder(quote.id)
        const entry: Listed = { quote, order, tracking: order ? yield* trackingOf(quote, order) : null }

        return entry
      }),
    { concurrency: "unbounded" }
  )
})

const shortDay = (day: string) =>
  new Date(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })

/** When a drawn order's results are expected, as the lab estimates it; undefined before the draw and once they're in. */
const expectedOf = ({ order, tracking }: Listed) => {
  const results = tracking?.results

  if (order?.status !== "drawn" || !results?.expected_on) return undefined

  return results.status === "late"
    ? "Later than usual; we're asking the lab where they are"
    : `By ${shortDay(results.expected_on)}`
}

const STATUS_LABELS: Record<string, string> = {
  awaiting_consent: "Waiting for your consent",
  consented: "Consented, not paid yet",
  expired: "Expired",
  paid: "Paid; we're placing it with the lab",
  ordered: "Ordered; booking your draw",
  booked: "Draw booked",
  drawn: "Your sample is at the lab",
  resulted: "Results are in",
  cancelled: "Cancelled",
  failed: "Couldn't be placed"
}

const drawOf = ({ quote, order }: Listed) => {
  const at = order?.appointment ?? quote.slot

  if (!at) return "Not picked yet"
  const site = order?.appointment ? order.appointment.site_name : quote.slot?.site_name

  return `${localTime(at.start, at.timezone)}${site ? `, ${site}` : ""}${order?.appointment ? "" : " (not booked yet)"}`
}

const prompt = (quoteId: string) => `Read my bloodwork.sh results for quote ${quoteId} with get_results.`

const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${esc(value)}">`

const sharing = (quote: Quote, hash: string, token: string) => {
  if (!quote.consented_at) {
    return `<p class="muted">Not consented yet. <a href="/q/${quote.id}">Open its page</a>; consent needs the link we emailed you then.</p>`
  }

  const on = quote.results_opt_in === true

  return `<form method="post" action="/orders/sharing" class="switch">${hidden("h", hash)}${hidden("t", token)}${hidden("quote_id", quote.id)}${hidden("share", on ? "off" : "on")}
<button type="submit" role="switch" aria-checked="${on}" aria-labelledby="share-${quote.id}">${on ? "On" : "Off"}</button>
<span id="share-${quote.id}">Let my agent see these results</span>
</form>
${
  on
    ? `<p>Your agent reads them with the quote id. Give it this prompt:</p>\n<code class="copy">${esc(prompt(quote.id))}</code>`
    : `<p class="muted">Your agent can't read these results. We email them to you either way.</p>`
}`
}

const item = (entry: Listed, hash: string, token: string) => {
  const { quote, order } = entry
  const expected = expectedOf(entry)
  const tests = quote.markers.map((m) => m.name).join(", ")
  const status = STATUS_LABELS[order?.status ?? statusOf(quote)] ?? order?.status ?? statusOf(quote)

  const paid = order
    ? `${money(order.amount_cents)} ${order.payment_rail === "card" ? "by card" : "from your agent's wallet"}${order.refunded_at ? " (refunded)" : ""}`
    : `Not paid yet (${money(quote.card_cents)} by card)`

  return `<section aria-labelledby="q-${quote.id}" id="${quote.id}">
<h2 id="q-${quote.id}">${esc(tests)} at ${esc(LAB_NAMES[quote.lab])}</h2>
<dl class="facts">
<dt>Status</dt><dd>${esc(status)}</dd>
<dt>Draw</dt><dd>${esc(drawOf(entry))}</dd>${
    expected
      ? `
<dt>Results expected</dt><dd>${esc(expected)}</dd>`
      : ""
  }
<dt>Price paid</dt><dd>${esc(paid)}</dd>
<dt>Quote id</dt><dd><code>${quote.id}</code></dd>
</dl>
${sharing(quote, hash, token)}
</section>`
}

/** The email's orders, and its quotes that can still be ordered. */
const listPage = Effect.fn("ordersPage.listPage")(function* (hash: string, token: string) {
  const entries = (yield* listed(hash)).filter(({ quote, order }) => order || !isExpired(quote))
  const until = expiryOf(token).toLocaleString("en-US", { timeStyle: "short", dateStyle: "medium", timeZone: "UTC" })
  const query = `h=${hash}&amp;t=${esc(encodeURIComponent(token))}`

  return shell(
    "Your orders",
    `${STYLE}
<h1>Your orders</h1>
<p class="muted">This link works until ${esc(until)} UTC.</p>
${entries.length ? entries.map((e) => item(e, hash, token)).join("\n") : "<section><p>We have no orders or open quotes for this email.</p></section>"}
<section aria-labelledby="data">
<h2 id="data">Your data</h2>
<p>Everything we hold for this email, as JSON: your quotes and orders, and your consents and when you gave them. The results of each order with results are read from the lab as you download; we keep none.</p>
<a class="button" href="/orders/export?${query}" download>Download my data (JSON)</a>
</section>`
  )
})

// ── the data download ─────────────────────────────────────────────────────────

/** A resulted order's results, read from Junction now; when the lab doesn't answer, the export says so. */
const exportedResults = (quote: Quote, orderId: string) =>
  resultsOf(orderId).pipe(
    Effect.map((found) => (found ? reportView(found) : null)),
    Effect.catch((error) =>
      Effect.as(Effect.logError(`orders export: results for ${quote.id} weren't read`, error), {
        error: "The lab didn't answer. Download again in a few minutes."
      })
    )
  )

/** Everything we hold for the email whose hash is `hash`, as the data download answers it. */
const exported = Effect.fn("ordersPage.exported")(function* (hash: string) {
  const entries = yield* listed(hash)

  const quotes = yield* Effect.forEach(
    entries,
    ({ quote, order }) =>
      Effect.gen(function* () {
        const orderId = order?.status === "resulted" ? order.junction_order_id : null
        const results = orderId ? yield* exportedResults(quote, orderId) : null

        return {
          quote_id: quote.id,
          created_at: quote.created_at,
          updated_at: quote.updated_at,
          expires_at: quote.expires_at,
          patient: {
            first_name: quote.first_name,
            last_name: quote.last_name,
            dob: quote.dob,
            sex: quote.sex,
            email: quote.email,
            phone: quote.phone,
            address: quote.address,
            zip: quote.zip
          },
          contact_deleted_at: quote.contact_deleted_at,
          tests: quote.markers.map((m) => ({
            name: m.name,
            quest: m.quest?.code ?? null,
            labcorp: m.labcorp?.code ?? null
          })),
          lab: quote.lab,
          lab_name: LAB_NAMES[quote.lab],
          price: {
            estimate_cents: quote.estimate_cents,
            card_cents: quote.card_cents,
            wallet_cents: quote.wallet_cents
          },
          slot: quote.slot,
          consent: {
            email_verified_at: quote.email_verified_at,
            consented_at: quote.consented_at,
            consents: quote.consents,
            results_opt_in: quote.results_opt_in
          },
          order: order
            ? {
                status: order.status,
                placed_at: order.created_at,
                updated_at: order.updated_at,
                payment: {
                  rail: order.payment_rail,
                  reference: order.payment_id,
                  amount_cents: order.amount_cents,
                  payer: order.payer,
                  refund_id: order.refund_id,
                  refunded_at: order.refunded_at
                },
                appointment: order.appointment,
                final_result_at: order.final_result_at
              }
            : null,
          results
        }
      }),
    { concurrency: "unbounded" }
  )

  return { exported_at: new Date(yield* Clock.currentTimeMillis).toISOString(), quotes }
})

// ── routes ────────────────────────────────────────────────────────────────────

const field = (source: FormData | URLSearchParams, name: string) => {
  const value = source.get(name)

  return typeof value === "string" ? value.trim() : ""
}

/** The link's email hash, if its token verifies. */
const signedHash = Effect.fn("ordersPage.signedHash")(function* (source: FormData | URLSearchParams) {
  const hash = field(source, "h")

  return /^[0-9a-f]{64}$/.test(hash) && (yield* verifyOrders(hash, field(source, "t"))) ? hash : undefined
})

/**
 * `POST /orders`: the link is asked for after the response, so the page and its timing are the same whether or not we
 * know the email.
 */
const askForLink = Effect.fn("ordersPage.askForLink")(function* (request: Request) {
  const email = field(yield* bodyForm(request), "email")

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return formPage("Enter the email your blood tests were ordered with.", 422)
  }

  yield* background("orders link", requestLink(email, request.headers.get("cf-connecting-ip") ?? "unknown"))

  return sentPage()
})

/** `POST /orders/sharing`: turns the agent's access to one of the email's quotes' results on or off. */
const sharingSwitch = Effect.fn("ordersPage.sharingSwitch")(function* (request: Request) {
  const form = yield* bodyForm(request)
  const hash = yield* signedHash(form)

  if (!hash) return expiredPage()
  const id = field(form, "quote_id")
  const quote = (yield* quotesByEmailHash(hash)).find((q) => q.id === id)

  if (!quote) return new Response("Not found", { status: 404 })
  yield* setResultsSharing(quote, field(form, "share") === "on")

  return new Response(null, {
    status: 303,
    headers: { location: `/orders?h=${hash}&t=${encodeURIComponent(field(form, "t"))}#${quote.id}` }
  })
})

/** `GET /orders/export`: everything we hold for the email, as a JSON download. */
const download = Effect.fn("ordersPage.download")(function* (url: URL) {
  const hash = yield* signedHash(url.searchParams)

  if (!hash) return expiredPage()
  const data = yield* exported(hash)

  return new Response(`${JSON.stringify(data, null, 2)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="bloodwork-data-${data.exported_at.slice(0, 10)}.json"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  })
})

/** `/orders` (the form, or the list behind a signed link), `POST /orders`, `/orders/sharing` and `/orders/export`. */
export const ordersPage = Effect.fn("ordersPage")(function* (request: Request, url: URL) {
  switch (`${request.method} ${url.pathname}`) {
    case "GET /orders":
    case "HEAD /orders": {
      if (!url.searchParams.has("h") && !url.searchParams.has("t")) return formPage()
      const hash = yield* signedHash(url.searchParams)

      return hash ? yield* listPage(hash, field(url.searchParams, "t")) : expiredPage()
    }

    case "POST /orders":
      return yield* askForLink(request)

    case "POST /orders/sharing":
      return yield* sharingSwitch(request)

    case "GET /orders/export":
      return yield* download(url)

    default:
      return new Response("Not found", { status: 404 })
  }
})
