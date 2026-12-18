// bloodwork.sh's MCP App (apps/bloodwork-site's src/widget/, registered in apps/bloodwork's src/mcp.ts) in the mock
// ChatGPT host (packages/chatgpt-plugin-mock), against the dev stack and Junction's sandbox:
//
// 1. find_slots, quote, handoff and get_order carry the widget's `ui://` URI (`ui.resourceUri` and
//    `openai/outputTemplate`), and no other tool does; the resource is `text/html;profile=mcp-app` with the dev origin
//    written in and a CSP of that origin alone.
// 2. find_slots renders the slot picker; choosing another day calls find_slots through the host with that `date`; and a
//    pick posts one `ui/message` naming the lab, site_code and booking_key.
// 3. get_order renders the quote-status card. Consent given through the emailed link reaches the host as exactly one
//    consent message, and a card payment (the dev seam, `devPay`; bloodwork-payments.ts pays on the page itself) as
//    exactly one payment message, neither said again.
//
//   bun e2e/bloodwork-widget.ts     starts `alchemy dev` (stage dev-bloodwork, :8710) and the mock host (:8704) unless
//                                    they're up; needs the root .env's Junction sandbox key and Stripe test keys
//
// Artifacts (screenshots, the host's messages, summary.md) in .e2e/<timestamp>/bloodwork-widget/.

import { resolve } from "node:path"
import { chromium, type Frame, type Page } from "playwright"
import { artifacts, DEV_PORT, devPay, mcpClient, startStack } from "./bloodwork-artifacts.ts"
import { check, type Json, reachable } from "./harness.ts"
import { spawnOwned } from "./owned.ts"

const REPO = resolve(import.meta.dirname, "..")

const BASE = `http://localhost:${DEV_PORT}`

const MOCK_URL = (process.env.MOCK_URL ?? "http://localhost:8704").replace(/\/$/, "")

const WIDGET_TOOLS = ["find_slots", "quote", "handoff", "get_order"]

const MESSAGE = "Hidden user message → model turn: "

const { facts, save, finish } = await artifacts("bloodwork-widget")

const { rpc, answer, email } = mcpClient({ clientCapabilities: {}, mailMs: 20_000, untilMs: 60_000 })

const until = async (what: string, test: () => Promise<boolean>, ms = 20_000) => {
  const deadline = Date.now() + ms

  while (!(await test())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await Bun.sleep(200)
  }
}

// ── the mock host ─────────────────────────────────────────────────────────────

declare global {
  interface Window {
    // The mock host's script API (packages/chatgpt-plugin-mock).
    mock?: { ready: () => boolean } & Record<string, (...a: Array<unknown>) => unknown>
  }
}

/** The mock host, started against the dev stack's MCP unless it's already up. */
const startMock = async () => {
  if (await reachable(MOCK_URL)) return () => {}

  const child = spawnOwned("bun", ["run", "dev"], {
    cwd: `${REPO}/packages/chatgpt-plugin-mock`,
    stdio: "ignore",
    env: { ...process.env, PORT: new URL(MOCK_URL).port, MCP_URL: `http://mcp.localhost:${DEV_PORT}/` }
  })

  const deadline = Date.now() + 60_000

  while (!(await reachable(MOCK_URL))) {
    if (Date.now() > deadline) throw new Error(`${MOCK_URL} did not come up`)
    await Bun.sleep(500)
  }

  return () => child.pid && process.kill(-child.pid, "SIGTERM")
}

/**
 * The widget's frame (the mock's sandbox frame holds it as a srcdoc frame) once it shows `text`: running a tool
 * remounts the widget, so the frame of an earlier run may still be there for a moment.
 */
const widget = async (page: Page, text: string): Promise<Frame> => {
  let found: Frame | undefined
  await until(`the widget to show "${text}"`, async () => {
    for (const frame of page.frames()) {
      if (frame.url() !== "about:srcdoc" || frame.isDetached()) continue

      const shown = await frame
        .getByText(text)
        .first()
        .isVisible()
        .catch(() => false)

      if (shown) found = frame
    }

    return found !== undefined
  })

  return found!
}

/** The hidden user messages the widget has sent, as the mock host shows them. */
const sent = async (page: Page) =>
  (await page.getByText(MESSAGE).allTextContents()).map((text) => text.slice(text.indexOf(MESSAGE) + MESSAGE.length))

/**
 * The mock host, its control panel hidden: it floats over the widget's top right, where the picker's later days are,
 * and the checks drive the mock through window.mock.
 */
const openHost = async (browser: Awaited<ReturnType<typeof chromium.launch>>) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
  const errors: Array<string> = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto(MOCK_URL)
  await page.waitForFunction(() => window.mock?.ready())
  await page.addStyleTag({ content: ".dialkit-root { display: none !important; }" })

  return { page, errors }
}

const run = (page: Page, tool: string, args: Json) =>
  page.evaluate(([tool, args]) => window.mock!.run!(tool, args), [tool, args] as const)

/** Two of the status card's reads: long enough to see a message said twice. */
const TWO_STATUS_READS_MS = 11_000

// ── a quote ───────────────────────────────────────────────────────────────────

/** A quote for ApoB + HbA1c in Austin with a time picked, and its emailed consent link. */
const slottedQuote = async () => {
  const patient = {
    first_name: "Ada",
    last_name: "Lovelace",
    dob: "1985-12-10",
    sex: "female",
    email: `ada.widget.${Date.now()}@example.com`,
    phone: "+15125550123",
    address: { line1: "500 W 2nd St", city: "Austin", state: "TX", zip: "78701" }
  }

  const tests = [
    { quest: "5224", labcorp: "167015" },
    { quest: "496", labcorp: "001453" }
  ]

  const quoted = await answer("quote", { patient, tests, radius_miles: 10 })
  const slots = await answer("find_slots", { zip: "78701", radius_miles: 10, lab: quoted.lab, times_per_site: 6 })
  const site = slots.labs[0].sites[0]
  const time = site.times[Math.min(3, site.times.length - 1)]

  await answer("quote", {
    quote_id: quoted.quote_id,
    slot: { lab: quoted.lab, site_code: site.site_code, booking_key: time.booking_key }
  })

  const mail = await email(`/q/${quoted.quote_id}?t=`)
  const link = mail.text.match(new RegExp(`${BASE}/q/q_[0-9a-f]{32}\\?t=[\\w.-]+`))![0]

  return { quoteId: quoted.quote_id as string, link }
}

const consent = async (quoteId: string, link: string) => {
  const token = new URL(link).searchParams.get("t")!
  await fetch(link)

  const form = new URLSearchParams({
    t: token,
    "hipaa-authorization": "on",
    "telehealth-informed-consent": "on",
    "terms-of-use": "on",
    results: "on"
  })

  const response = await fetch(`${BASE}/q/${quoteId}/consent`, { method: "POST", body: form })

  if (response.status !== 200) throw new Error(`consent answered ${response.status}`)
}

// ── the run ───────────────────────────────────────────────────────────────────

const stopStack = await startStack()

const stopMock = await startMock()

const browser = await chromium.launch()

try {
  await check("1. the four tools carry the widget, and its resource is an MCP App page with our CSP", async (c) => {
    const listed = await rpc("tools/list", {})
    const tools = listed.result.tools as Array<{ name: string; _meta?: Json }>
    const withWidget = tools.filter((t) => t._meta?.ui?.resourceUri).map((t) => t.name)
    c.expect(
      withWidget.toSorted().join() === WIDGET_TOOLS.toSorted().join(),
      `tools with the widget: ${withWidget.join(", ")}`
    )
    const uri = tools.find((t) => t.name === "find_slots")!._meta!.ui.resourceUri as string
    c.expect(/^ui:\/\/bloodwork\/widget-[0-9a-z]+\.html$/.test(uri), uri)
    c.expect(
      tools.every((t) => !t._meta?.ui || (t._meta.ui.resourceUri === uri && t._meta["openai/outputTemplate"] === uri)),
      "a tool's ui.resourceUri and openai/outputTemplate differ"
    )

    const read = await rpc("resources/read", { uri }, uri)
    c.expect(read.result, `resources/read: ${JSON.stringify(read.error)}`)
    const content = read.result.contents[0]
    c.expect(content.mimeType === "text/html;profile=mcp-app", content.mimeType)
    c.expect(content.text.includes(`<meta name="bloodwork-origin" content="${BASE}" />`), "the origin isn't written in")
    c.expect(
      JSON.stringify(content._meta.ui.csp) === JSON.stringify({ connectDomains: [BASE], resourceDomains: [BASE] }),
      JSON.stringify(content._meta.ui.csp)
    )
    c.expect(content._meta.ui.csp.frameDomains === undefined, "the widget asks for frame domains")
    facts.push(`Widget ${uri}: ${Math.round(content.text.length / 1024)} KB of HTML`)
  })

  const { page, errors } = await openHost(browser)

  // The widget's tools/call requests, through the mock's MCP proxy.
  const widgetCalls: Array<Json> = []
  page.on("request", (request) => {
    if (request.url() === `${MOCK_URL}/mcp` && request.headers()["mcp-name"] === "find_slots") {
      widgetCalls.push(request.postDataJSON())
    }
  })

  await check("2a. find_slots renders the slot picker", async () => {
    await run(page, "find_slots", { zip: "78701", radius_miles: 10, times_per_site: 100 })
    const w = await widget(page, "Pick a time")
    await w.getByRole("radio").first().waitFor()
    await save("picker.png", await page.screenshot({ fullPage: true }))
  })

  await check("2b. choosing another day calls find_slots through the host with that date", async (c) => {
    const w = await widget(page, "Pick a time")
    const before = widgetCalls.length
    const days = w.locator('button[aria-label*="open time"]:not([disabled])')
    const count = await days.count()
    c.expect(count > 1, `${count} days with open times`)
    await days.nth(1).click()
    await until("the widget's find_slots call", async () => widgetCalls.length > before)
    const call = widgetCalls.at(-1)!
    const args = call.params.arguments
    c.expect(/^\d{4}-\d{2}-\d{2}$/.test(args.date) && args.zip === "78701", JSON.stringify(args))
    c.note(`find_slots ${JSON.stringify(args)}`)
    await save("picker-day.png", await page.screenshot({ fullPage: true }))
  })

  await check("2c. a pick posts one ui/message with the lab, site_code and booking_key", async (c) => {
    const w = await widget(page, "Pick a time")
    const chip = w.getByRole("radio").first()
    await chip.click()
    await w.getByRole("button", { name: "Choose this time" }).click()
    await until("the pick's message", async () => (await sent(page)).length === 1)
    const [message = ""] = await sent(page)
    c.expect(
      /^I'll take .+ \(lab (quest|labcorp), site_code \S+, booking_key \S+\)\.$/.test(message),
      `message: ${message}`
    )
    await w.getByText("Chosen", { exact: true }).waitFor()
    facts.push(`Pick: ${message}`)
    await save("picker-chosen.png", await page.screenshot({ fullPage: true }))
  })

  await check("3. consent and payment on the page each reach the chat as exactly one message", async (c) => {
    const { quoteId, link } = await slottedQuote()
    const already = (await sent(page)).length
    await run(page, "get_order", { quote_id: quoteId })
    const w = await widget(page, "Waiting for consent")
    await save("status-waiting.png", await page.screenshot({ fullPage: true }))

    await consent(quoteId, link)
    await until("the consent message", async () => (await sent(page)).length > already)
    await w.getByText("Consent given").waitFor()
    await save("status-consented.png", await page.screenshot({ fullPage: true }))

    await devPay(quoteId, "card", (await answer("get_order", { quote_id: quoteId })).price.card_cents)

    await until("the payment message", async () => (await sent(page)).length > already + 1, 30_000)
    await w.getByText("Paid", { exact: true }).first().waitFor()
    await Bun.sleep(TWO_STATUS_READS_MS)
    const messages = (await sent(page)).slice(already)
    c.expect(
      messages.join("|") === "I've given consent for my blood test|I've paid for my blood test",
      `messages: ${JSON.stringify(messages)}`
    )
    await save("status-paid.png", await page.screenshot({ fullPage: true }))
    await save("host-messages.json", await sent(page))
    facts.push(`Quote ${quoteId}: ${messages.join(", then ")}`)
  })

  await check("the widget threw no errors", async (c) => {
    c.expect(errors.length === 0, errors.join("\n"))
  })
} finally {
  await browser.close()
  stopMock()
  stopStack()
}

await finish("What happened")
