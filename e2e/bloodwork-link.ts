// A card by Stripe shared payment token from a real Link wallet (link-cli, @stripe/link-cli) paying bloodwork's
// `POST /v1/orders` under `alchemy dev`, by hand: a person approves one spend request and denies another in Link.
// Every spend request is `--test`, so Link returns test credentials and charges nothing, and the SPT is spent on our
// test-mode account (.env's BLOODWORK_STRIPE_SECRET_KEY, its profile BLOODWORK_STRIPE_PROFILE_ID).
//
// 1. A consented quote's `POST /v1/orders` answers 402 with a `stripe` challenge at the card price for our profile.
// 2. Approve: `link-cli mpp pay` creates a spend request for an SPT at that amount; the person approves it; the pay
//    step places the order as one succeeded PaymentIntent of exactly the card price, kept as a card payment. Paying
//    again answers the same order and charges nothing.
// 3. Deny: a second quote's spend request is denied; link-cli's pay step gets no token, and there's no order and no
//    PaymentIntent for it.
//
//   bun e2e/bloodwork-link.ts [--deny]   (--deny: only 3)
//
// Starts `alchemy dev` (stage dev-bloodwork, :8710) unless it's up. Needs link-cli logged in (`bunx link-cli auth
// login`) to a US or Canadian Link account with a payment method, and the person at the Link app or app.link.com for
// both approvals.
//
// Artifacts (each link-cli call's argv and output, the challenge, the PaymentIntent, summary.md) in
// .e2e/<timestamp>/bloodwork-link/.
import "./local.ts"
import { spawnSync } from "node:child_process"
import { artifacts, d1, mcpClient, startStack } from "./bloodwork-artifacts.ts"
import { check, type Json, section } from "./harness.ts"
import { stripeFor } from "./stripe.ts"

const { api: stripeApi } = stripeFor("BLOODWORK")

const BASE = "http://localhost:8710"

/** `--deny`: only the denied spend request (3). */
const DENY_ONLY = process.argv.includes("--deny")

const PROFILE = process.env.BLOODWORK_STRIPE_PROFILE_ID ?? ""

const LINK_CLI = new URL("../node_modules/.bin/link-cli", import.meta.url).pathname

if (!PROFILE.startsWith("profile_test_"))
  throw new Error("BLOODWORK_STRIPE_PROFILE_ID must be a profile_test_… in .env")

const { facts, save, finish } = await artifacts("bloodwork-link")

const { answer, email } = mcpClient({ clientCapabilities: {}, mailMs: 20_000, untilMs: 60_000 })

let calls = 0

/** Runs link-cli with JSON output; its last record (a poll prints every status it saw, the decision last). */
const link = async (args: ReadonlyArray<string>, label: string) => {
  calls += 1
  const run = spawnSync(LINK_CLI, [...args, "--format", "json"], { encoding: "utf8", timeout: 11 * 60_000 })

  const parsed = (() => {
    try {
      return JSON.parse(run.stdout) as Json
    } catch {
      return undefined
    }
  })()

  const record = Array.isArray(parsed) ? parsed.at(-1) : parsed
  await save(`link-${String(calls).padStart(2, "0")}-${label}.json`, {
    argv: args,
    status: run.status,
    output: parsed ?? run.stdout,
    stderr: run.stderr
  })

  return { ok: run.status === 0, record: record as Json, stderr: run.stderr, stdout: run.stdout }
}

/** A link-cli `_next` continuation (`{ command, args }`, the command group after `link-cli`) as its arguments. */
const next = (argv: { readonly command: string; readonly args: ReadonlyArray<string> }) => [argv.command, ...argv.args]

let patients = 0

/** A quote for ApoB in Austin with a time picked, consented through its emailed link. */
const consentedQuote = async () => {
  patients += 1

  const patient = {
    first_name: "Ada",
    last_name: "Lovelace",
    dob: "1985-12-10",
    sex: "female",
    email: `ada.link.${Date.now()}.${patients}@example.com`,
    phone: "+15125550123",
    address: { line1: "500 W 2nd St", city: "Austin", state: "TX", zip: "78701" }
  }

  const quoted = await answer("quote", { patient, tests: [{ quest: "5224", labcorp: "167015" }], radius_miles: 10 })
  const slots = await answer("find_slots", { zip: "78701", radius_miles: 10, lab: quoted.lab, times_per_site: 6 })
  const site = slots.labs[0].sites[0]
  const time = site.times[Math.min(3, site.times.length - 1)]

  const slotted = await answer("quote", {
    quote_id: quoted.quote_id,
    slot: { lab: quoted.lab, site_code: site.site_code, booking_key: time.booking_key }
  })

  const mail = await email(`/q/${quoted.quote_id}?t=`)
  const link = mail.text.match(/http:\/\/localhost:8710\/q\/q_[0-9a-f]{32}\?t=[\w.-]+/)![0]
  await fetch(link)

  const consented = await fetch(`${BASE}/q/${quoted.quote_id}/consent`, {
    method: "POST",
    body: new URLSearchParams({
      t: new URL(link).searchParams.get("t")!,
      "hipaa-authorization": "on",
      "telehealth-informed-consent": "on",
      "terms-of-use": "on",
      results: "on"
    }),
    redirect: "manual"
  })

  if (consented.status !== 200) throw new Error(`consent answered ${consented.status}`)

  return slotted
}

const context = (quoteId: string, cents: number) =>
  `The user asked their agent to order an ApoB blood test from bloodwork.sh (quote ${quoteId}), drawn at a lab in Austin, TX, for $${(cents / 100).toFixed(2)} by card, including the physician's order and the blood draw.`

/** Starts `mpp pay` for the quote: the pending spend request, its approval URL shown to the person. */
const requestPayment = async (quote: Json, ask: "APPROVE" | "DENY", label: string) => {
  const started = await link(
    [
      "mpp",
      "pay",
      `${BASE}/v1/orders`,
      "--test",
      "--data",
      JSON.stringify({ quote_id: quote.quote_id }),
      "--context",
      context(quote.quote_id, quote.price.card_cents)
    ],
    `${label}-create`
  )

  if (!started.ok || !started.record?.id) throw new Error(`mpp pay: ${started.stderr || started.stdout}`)
  const url = started.record.approval_url as string
  console.log(`\n  ▶ ${ask} this spend request in Link (${quote.price.card_cents}¢): ${url}\n`)
  spawnSync("open", [url])

  return started.record
}

/** Waits for the spend request to leave pending_approval (link-cli's own poll, up to 10 minutes). */
const decided = async (spendRequest: Json, label: string) => {
  const polled = await link(next(spendRequest._next.poll_argv), `${label}-poll`)

  return polled.record
}

const intentsSince = async (since: number) => {
  const listed = await stripeApi("GET", "payment_intents", { limit: 100, created: { gte: since } })

  return listed.data as Array<Json>
}

// ── the run ───────────────────────────────────────────────────────────────────

const stop = await startStack({ BLOODWORK_STRIPE_PROFILE_ID: PROFILE })

const started = Math.floor(Date.now() / 1000) - 5

try {
  section("bloodwork-link")

  let approveQuote: Json
  let approveRequest: Json
  let order: Json

  await check("1. link-cli is logged in to a Link account with a payment method", async (c) => {
    const status = await link(["auth", "status"], "auth")
    c.expect(status.record?.authenticated === true, "not logged in: bunx link-cli auth login")
    const methods = await link(["payment-methods", "list"], "payment-methods")
    const listed = Array.isArray(JSON.parse(methods.stdout)) ? (JSON.parse(methods.stdout) as Array<Json>) : []
    c.expect(listed.length > 0, "no payment method: add one at https://app.link.com/wallet")
  })

  if (!DENY_ONLY) {
    await check(
      "1. POST /v1/orders answers 402 with a stripe challenge at the card price for our profile",
      async (c) => {
        approveQuote = await consentedQuote()

        const response = await fetch(`${BASE}/v1/orders`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ quote_id: approveQuote.quote_id })
        })

        const authenticate = response.headers.get("www-authenticate") ?? ""
        await save("challenge.txt", authenticate)
        c.expect(response.status === 402, `status ${response.status}`)
        const decoded = await link(["mpp", "decode", "--challenge", authenticate], "decode")
        const challenge = decoded.record?.challenges?.[0] ?? decoded.record
        c.expect(challenge?.network_id === PROFILE, `network_id ${challenge?.network_id}`)
        c.expect(
          challenge?.request_json?.amount === String(approveQuote.price.card_cents) &&
            challenge?.request_json?.currency === "usd",
          `amount ${challenge?.request_json?.amount} ${challenge?.request_json?.currency}, card ${approveQuote.price.card_cents}`
        )
      }
    )

    await check(
      "2. an approved spend request pays the order: one PaymentIntent of the card price, a card payment",
      async (c) => {
        approveRequest = await requestPayment(approveQuote, "APPROVE", "approve")
        c.expect(
          approveRequest.credential_type === "shared_payment_token",
          `credential ${approveRequest.credential_type}`
        )
        c.expect(approveRequest.network_id === PROFILE, `network ${approveRequest.network_id}`)
        c.expect(approveRequest.amount === approveQuote.price.card_cents, `amount ${approveRequest.amount}`)
        const status = await decided(approveRequest, "approve")
        c.expect(status?.status === "approved", `the spend request is ${status?.status}; it was to be approved`)

        const paid = await link(next(approveRequest._next.pay_argv), "approve-pay")
        c.expect(paid.ok, `pay: ${paid.stderr || paid.stdout}`.slice(0, 400))

        const rows = await d1<{ quote_id: string }>(
          "SELECT quote_id FROM orders WHERE quote_id = ?",
          approveQuote.quote_id
        )

        c.expect(rows.length === 1, `${rows.length} order rows`)
        order = await answer("get_order", { quote_id: approveQuote.quote_id })
        await save("order.json", order)
        const payment = order.order.payment
        c.expect(payment.rail === "card" && /^pi_/.test(payment.reference), `payment ${JSON.stringify(payment)}`)
        c.expect(payment.amount_cents === approveQuote.price.card_cents, `charged ${payment.amount_cents}`)
        const intent = await stripeApi("GET", `payment_intents/${payment.reference}`)
        await save("payment-intent.json", intent)
        c.expect(
          intent.status === "succeeded" && intent.amount === approveQuote.price.card_cents,
          `intent ${intent.status}`
        )
        facts.push(
          `Approved ${approveRequest.id}: ${approveQuote.quote_id} paid ${payment.amount} by card in ${payment.reference} (${intent.status})`
        )
      }
    )

    await check("2. paying again answers the same order and charges nothing", async (c) => {
      const again = await link(next(approveRequest._next.pay_argv), "approve-again")
      const intents = (await intentsSince(started)).filter((intent) => intent.status === "succeeded")
      c.expect(intents.length === 1, `${intents.length} succeeded PaymentIntents`)
      c.expect(intents[0]?.id === order.order.payment.reference, "a different PaymentIntent")
      c.note(`link-cli ${again.ok ? "answered" : "refused"}: ${(again.stdout || again.stderr).slice(0, 200)}`)
    })
  }

  await check("3. a denied spend request pays nothing: no token, no order, no PaymentIntent", async (c) => {
    const quote = await consentedQuote()
    const request = await requestPayment(quote, "DENY", "deny")
    const status = await decided(request, "deny")
    c.expect(status?.status === "denied", `the spend request is ${status?.status}; it was to be denied`)
    c.expect(!status?.shared_payment_token, "a denied request carries a token")

    const pay = await link(next(request._next.pay_argv), "deny-pay")
    c.expect(!pay.ok, "link-cli paid a denied spend request")
    const rows = await d1<{ quote_id: string }>("SELECT quote_id FROM orders WHERE quote_id = ?", quote.quote_id)
    c.expect(rows.length === 0, `${rows.length} order rows`)
    const intents = await intentsSince(started)
    c.expect(intents.length === (DENY_ONLY ? 0 : 1), `${intents.length} PaymentIntents since the run started`)
    facts.push(`Denied ${request.id}: ${quote.quote_id} unpaid; link-cli: ${(pay.stderr || pay.stdout).slice(0, 160)}`)
  })
} finally {
  stop()
}

await finish("What happened")
