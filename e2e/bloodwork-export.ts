// bloodwork's orders page, `/orders` (apps/bloodwork/src/ordersPage.ts), under `alchemy dev`, against Junction's
// sandbox:
//
// Ada is quoted over MCP, consents on her quote's page without sharing results, is paid on the wallet rail (the dev
// seam, `devPay`) and moved to final results by the dev seam; she then has a second, live quote (its link opened, which
// verifies the email, but not consented). Bo, another patient, has a consented quote of his own.
//
// 1. The form: `/orders` is a form with one email field, not frameable.
// 2. An unknown email gets the same page as a known one, and no email is sent.
// 3. A known email gets the link (dev mail capture); the page lists her order (tests, lab, local draw time, status,
//    price paid, quote id) and her live quote, newest first.
// 4. The switch: get_results refuses (results_not_shared) until "Let my agent see these results" is on, answers then,
//    and refuses again once it's off; get_order's consent.results_opt_in follows it.
// 5. "Download my data (JSON)": her quotes with consents and their times, her order with its live results, and
//    nothing of Bo's.
// 6. A tampered link, a link for another email and an expired one (the dev seam signs one already past) are refused.
// 7. Rate limit: a fourth request for the same email within the hour sends no fourth email.
// 8. Pirsch: a page view of `/orders`, carrying no email, hash or token.
//
//   bun e2e/bloodwork-export.ts     starts `alchemy dev` (stage dev-bloodwork, :8710) unless it's up; needs the root
//                                    .env's Junction sandbox key and the internet
//
// Artifacts (MCP transcript, pages, emails, the JSON download, Pirsch requests, summary.md) in
// .e2e/<timestamp>/bloodwork-export/.

import { readdir, readFile } from "node:fs/promises"
import { artifacts, devPay, MAIL, mcpClient, shapesChecked, startStack } from "./bloodwork-artifacts.ts"
import { check, type Json, section } from "./harness.ts"

const BASE = "http://localhost:8710"

const RUN = Date.now()

/** This run's client address, so the per-address limit counts only this run. */
const IP = `198.51.100.${RUN % 250}`

const { facts, save, finish } = await artifacts("bloodwork-export")

const { transcript, rpc, answer, email, orderStatus, shapes } = mcpClient({
  clientCapabilities: {},
  mailMs: 30_000,
  untilMs: 90_000
})

const person = (first: string, phone: string) => ({
  first_name: first,
  last_name: "Export",
  dob: "1986-04-05",
  sex: "female" as const,
  email: `${first.toLowerCase()}.export.${RUN}@example.com`,
  phone,
  address: { line1: "500 W 2nd St", city: "Austin", state: "TX", zip: "78701" }
})

const ADA = person("Ada", "+15125550301")

const BO = person("Bo", "+15125550302")

const TESTS = [{ quest: "5224", labcorp: "167015" }]

// ── helpers ───────────────────────────────────────────────────────────────────

/** A quote for `who` with a time a few hours out; its consent token from the email. */
const quoted = async (who: typeof ADA) => {
  const first = await answer("quote", { patient: who, tests: TESTS, radius_miles: 10 })
  const slots = await answer("find_slots", { zip: "78701", radius_miles: 10, lab: first.lab, times_per_site: 6 })
  const site = slots.labs[0].sites[0]
  const time = site.times[Math.min(3, site.times.length - 1)]

  await answer("quote", {
    quote_id: first.quote_id,
    slot: { lab: first.lab, site_code: site.site_code, booking_key: time.booking_key }
  })

  const mail = await email(`/q/${first.quote_id}?t=`)
  const link = mail.text.match(/http:\/\/localhost:8710\/q\/q_[0-9a-f]{32}\?t=[\w.-]+/)![0]

  return { quoteId: first.quote_id as string, link, token: new URL(link).searchParams.get("t")! }
}

/** Consents on the quote's page, without sharing results. */
const consent = async (quoteId: string, token: string) => {
  const response = await fetch(`${BASE}/q/${quoteId}/consent`, {
    method: "POST",
    body: new URLSearchParams({
      t: token,
      "hipaa-authorization": "on",
      "telehealth-informed-consent": "on",
      "terms-of-use": "on"
    }),
    redirect: "manual"
  })

  if (response.status !== 200) throw new Error(`consent answered ${response.status}`)
}

const simulate = async (quoteId: string, query: string) => {
  const response = await fetch(`${BASE}/dev/orders/${quoteId}/simulate?${query}`, { method: "POST" })

  if (!response.ok) throw new Error(`simulate ${quoteId} ${query}: ${response.status} ${await response.text()}`)
}

/** Asks for the orders link for `address`, as the form does. */
const ask = async (address: string) => {
  const response = await fetch(`${BASE}/orders`, {
    method: "POST",
    headers: { "cf-connecting-ip": IP },
    body: new URLSearchParams({ email: address })
  })

  return { status: response.status, html: await response.text() }
}

/** The captured orders-link emails, by file name. */
const linkEmails = async () => {
  const files = await readdir(`${MAIL}/text`).catch(() => [])
  const found = new Map<string, string>()

  for (const file of files) {
    const text = await readFile(`${MAIL}/text/${file}`, "utf8")

    if (text.includes("/orders?h=")) found.set(file, text)
  }

  return found
}

/** The orders-link emails that arrived since `before`, after waiting `ms` for them. */
const newLinkEmails = async (before: Map<string, string>, ms: number) => {
  await Bun.sleep(ms)

  return [...(await linkEmails())].filter(([file]) => !before.has(file)).map(([, text]) => text)
}

const LINK = /http:\/\/localhost:8710\/orders\?h=[0-9a-f]{64}&t=[\w.-]+/

const getResults = (quoteId: string) =>
  rpc("tools/call", { name: "get_results", arguments: { quote_id: quoteId } }, "get_results")

/** Flips the switch for `quoteId` on the page at `link`, as its form posts. */
const share = async (link: string, quoteId: string, on: boolean) => {
  const params = new URL(link).searchParams

  return fetch(`${BASE}/orders/sharing`, {
    method: "POST",
    body: new URLSearchParams({
      h: params.get("h")!,
      t: params.get("t")!,
      quote_id: quoteId,
      share: on ? "on" : "off"
    }),
    redirect: "manual"
  })
}

// ── the run ───────────────────────────────────────────────────────────────────

const stop = await startStack()

/**
 * The token with one character in the middle of its MAC changed (not the last: its low bits are padding, which decoding
 * drops).
 */
const tamper = (token: string) => {
  const at = token.indexOf(".") + 10

  return `${token.slice(0, at)}${token[at] === "A" ? "B" : "A"}${token.slice(at + 1)}`
}

try {
  section("bloodwork-export")

  let adaOrder = ""
  let adaLive = ""
  let boQuote = ""

  await check(
    "setup: Ada's order is paid and resulted without sharing; she has a live quote; Bo has his own",
    async (c) => {
      const ada = await quoted(ADA)
      adaOrder = ada.quoteId
      await consent(ada.quoteId, ada.token)
      await devPay(ada.quoteId, "mpp")
      await orderStatus(ada.quoteId, "ordered")
      await simulate(ada.quoteId, "status=requisition_created")
      await orderStatus(ada.quoteId, "booked")
      await simulate(ada.quoteId, "status=completed&interpretation=normal")
      const resulted = await orderStatus(ada.quoteId, "resulted")
      c.expect(resulted.consent.results_opt_in === false, JSON.stringify(resulted.consent))

      const live = await quoted(ADA)
      adaLive = live.quoteId
      c.expect((await fetch(live.link)).ok, "Ada's second consent link didn't open")

      const bo = await quoted(BO)
      boQuote = bo.quoteId
      await consent(bo.quoteId, bo.token)

      facts.push(
        `Ada: order ${adaOrder} (resulted, not shared) and live quote ${adaLive}; Bo: consented quote ${boQuote}`
      )
    }
  )

  await check("1. /orders is a form with one email field, and can't be framed", async (c) => {
    const response = await fetch(`${BASE}/orders`)
    const html = await response.text()
    await save("orders-form.html", html)
    c.expect(response.status === 200, `answered ${response.status}`)
    c.expect((html.match(/<input /g) ?? []).length === 1 && /type="email" name="email"/.test(html), "the form's fields")
    c.expect(
      response.headers.get("content-security-policy")?.includes("frame-ancestors 'none'") === true,
      `CSP ${response.headers.get("content-security-policy")}`
    )
  })

  let link = ""
  let unknownPage = ""

  await check("2. an unknown email gets the same page and no email", async (c) => {
    const before = await linkEmails()
    const unknown = await ask(`nobody.export.${RUN}@example.com`)
    unknownPage = unknown.html
    await save("orders-sent-unknown.html", unknown.html)
    c.expect(unknown.status === 200 && /a link to them is on its way/.test(unknown.html), `answered ${unknown.status}`)
    const arrived = await newLinkEmails(before, 5000)
    c.expect(arrived.length === 0, `${arrived.length} emails for an unknown address`)
  })

  await check(
    "3. a known email gets the same page and the link; the page lists her order and live quote",
    async (c) => {
      const before = await linkEmails()
      const known = await ask(ADA.email.toUpperCase())
      await save("orders-sent-known.html", known.html)
      c.expect(known.status === 200 && known.html === unknownPage, "the known email's page differs from the unknown's")
      const arrived = await newLinkEmails(before, 3000)
      c.expect(arrived.length === 1, `${arrived.length} emails`)
      await save("orders-email.txt", arrived[0] ?? "")
      link = arrived[0]?.match(LINK)?.[0] ?? ""
      c.expect(link !== "", "no link in the email")

      const response = await fetch(link)
      const html = await response.text()
      await save("orders-page.html", html)
      c.expect(response.status === 200, `the link answered ${response.status}`)
      c.expect(html.includes(adaOrder) && html.includes(adaLive), "the page doesn't list both quotes")
      c.expect(!html.includes(boQuote), "the page lists Bo's quote")
      c.expect(html.indexOf(adaLive) < html.indexOf(adaOrder), "not newest first")
      c.expect(/Apolipoprotein B/.test(html) && /Quest Diagnostics|Labcorp/.test(html), "tests or lab")
      c.expect(/Results are in/.test(html), "the order's status")
      c.expect(/\$\d+\.\d{2} from your agent&#39;s wallet/.test(html), "the price paid")
      c.expect(/\d:\d\d (AM|PM) [A-Z]{2,5}\b/.test(html), "the draw time in the center's zone")
      c.expect(html.includes("/orders/export?"), "no download link")
      facts.push(`Orders link: ${link.replace(/t=[\w.-]+/, "t=…")}`)
    }
  )

  await check("4. the switch makes get_results answer, where before it refused; off refuses again", async (c) => {
    const before = await getResults(adaOrder)
    c.expect(before.result?.structuredContent?.error?.code === "results_not_shared", JSON.stringify(before))

    c.expect(
      /bloodwork\.sh\/orders/.test(before.result.structuredContent.error.guidance),
      "the refusal doesn't mention bloodwork.sh/orders"
    )

    const on = await share(link, adaOrder, true)
    c.expect(on.status === 303, `turning it on answered ${on.status}`)
    const page = await (await fetch(link)).text()
    await save("orders-page-shared.html", page)
    c.expect(page.includes(`Read my bloodwork.sh results for quote ${adaOrder} with get_results.`), "no prompt")
    c.expect(/role="switch" aria-checked="true"/.test(page), "the switch isn't on")

    const results = await answer("get_results", { quote_id: adaOrder })
    await save("get-results-after-sharing.json", results)
    c.expect(results.report.status === "final" && results.results.length > 0, JSON.stringify(results.report))
    const view = await answer("get_order", { quote_id: adaOrder })
    c.expect(view.consent.results_opt_in === true, JSON.stringify(view.consent))

    const off = await share(link, adaOrder, false)
    c.expect(off.status === 303, `turning it off answered ${off.status}`)
    const after = await getResults(adaOrder)
    c.expect(after.result?.structuredContent?.error?.code === "results_not_shared", JSON.stringify(after))

    const notHers = await share(link, boQuote, true)
    c.expect(notHers.status === 404, `Bo's quote through Ada's link answered ${notHers.status}`)
    const bo = await answer("get_order", { quote_id: boQuote })
    c.expect(bo.consent.results_opt_in === false, "Bo's flag changed")

    facts.push(
      `get_results ${adaOrder}: refused (${before.result.structuredContent.error.code}), then ${results.results.length} results once shared, refused again once off`
    )
  })

  await check(
    "5. the JSON download has her quotes, consents, order and live results, and nothing of Bo's",
    async (c) => {
      const params = new URL(link).searchParams
      const response = await fetch(`${BASE}/orders/export?h=${params.get("h")}&t=${params.get("t")}`)
      const text = await response.text()
      await save("orders-export.json", text)
      c.expect(response.status === 200, `answered ${response.status}`)
      c.expect(
        /attachment; filename="bloodwork-data-/.test(response.headers.get("content-disposition") ?? ""),
        "disposition"
      )
      const data = JSON.parse(text) as Json

      c.expect(
        JSON.stringify(Object.keys(data).toSorted()) === JSON.stringify(["exported_at", "quotes"]),
        `keys ${Object.keys(data).join(", ")}`
      )

      const ids = (data.quotes as Array<Json>).map((q) => q.quote_id)
      c.expect(ids.length === 2 && ids.includes(adaOrder) && ids.includes(adaLive), `quotes ${ids.join(", ")}`)
      const order = (data.quotes as Array<Json>).find((q) => q.quote_id === adaOrder)!

      for (const key of [
        "quote_id",
        "created_at",
        "patient",
        "tests",
        "lab",
        "price",
        "slot",
        "consent",
        "order",
        "results"
      ]) {
        c.expect(key in order, `the order lacks ${key}`)
      }

      c.expect(
        order.consent.consented_at &&
          Object.keys(order.consent.consents ?? {}).length === 3 &&
          Object.values(order.consent.consents).every((at) => typeof at === "string"),
        `consents ${JSON.stringify(order.consent)}`
      )

      c.expect(order.order.status === "resulted" && order.order.payment.rail === "mpp", JSON.stringify(order.order))
      c.expect(order.results?.report?.status === "final" && order.results.results.length > 0, "no live results")
      c.expect(
        (data.quotes as Array<Json>).every((q) => q.patient.email === ADA.email),
        "a quote for another email"
      )

      for (const other of [boQuote, BO.email, BO.first_name, BO.phone]) {
        c.expect(!text.includes(other), `the download carries Bo's ${other}`)
      }

      facts.push(`Download: ${ids.length} quotes, ${order.results.results.length} results read from Junction`)
    }
  )

  await check("6. a tampered link, another email's hash and an expired link are refused", async (c) => {
    const params = new URL(link).searchParams
    const hash = params.get("h")!
    const token = params.get("t")!
    const tampered = `${BASE}/orders?h=${hash}&t=${tamper(token)}`
    const otherHash = `${BASE}/orders?h=${"0".repeat(64)}&t=${token}`
    const minted = await (await fetch(`${BASE}/dev/orders-link/${hash}?ttl=-60`, { method: "POST" })).json()
    const expired = (minted as { url: string }).url

    for (const [what, url] of [
      ["tampered", tampered],
      ["another email's hash", otherHash],
      ["expired", expired]
    ] as const) {
      const page = await fetch(url)
      const html = await page.text()
      c.expect(page.status === 403 && /This link has expired/.test(html), `${what}: ${page.status}`)
      c.expect(!html.includes(adaOrder), `${what}: the page lists her order`)
      const download = await fetch(url.replace("/orders?", "/orders/export?"))
      c.expect(download.status === 403, `${what} download: ${download.status}`)
    }

    const forgedShare = await fetch(`${BASE}/orders/sharing`, {
      method: "POST",
      body: new URLSearchParams({ h: hash, t: expired.split("t=")[1]!, quote_id: adaOrder, share: "on" }),
      redirect: "manual"
    })

    c.expect(forgedShare.status === 403, `an expired link's switch answered ${forgedShare.status}`)
    const view = await answer("get_order", { quote_id: adaOrder })
    c.expect(view.consent.results_opt_in === false, "the expired link changed the flag")
    await save("refused-links.json", { tampered, otherHash, expired: expired.replace(/t=[\w.-]+/, "t=…") })
  })

  await check("7. a fourth request for the same email within the hour sends no fourth email", async (c) => {
    const before = await linkEmails()

    for (let i = 0; i < 3; i += 1) {
      const page = await ask(ADA.email)
      c.expect(page.html === unknownPage, `request ${i + 2} answered another page`)
    }

    const arrived = await newLinkEmails(before, 5000)
    c.expect(arrived.length === 2, `${arrived.length} emails for requests 2 to 4 (3 an hour)`)
  })

  await check("8. Pirsch gets a page view of /orders with no email, hash or token", async (c) => {
    await fetch(`${BASE}/orders`, {
      headers: { "user-agent": "Mozilla/5.0 (Macintosh) Chrome/130.0.0.0 Safari/537.36", "cf-connecting-ip": IP }
    })
    await Bun.sleep(1500)
    const sent = (await (await fetch(`${BASE}/stand-ins/pirsch/requests`)).json()) as Array<Json>
    await save("pirsch-requests.json", sent)
    const views = sent.filter((r) => r.endpoint === "hit" && r.body.url === "https://bloodwork.sh/orders")
    c.expect(views.length > 0, "no page view of /orders")
    const params = new URL(link).searchParams
    const text = JSON.stringify(sent)

    for (const secret of [params.get("h")!, params.get("t")!, ADA.email, "orders?h="]) {
      c.expect(!text.includes(secret), `Pirsch got ${secret.slice(0, 16)}`)
    }

    facts.push(`Pirsch: ${views.length} page views of /orders`)
  })

  await shapesChecked(shapes)
} finally {
  await save("mcp-transcript.json", transcript)
  stop()
}

await finish("What happened")
