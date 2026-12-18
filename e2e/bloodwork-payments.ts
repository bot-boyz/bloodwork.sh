// bloodwork's payments, paid for real (apps/bloodwork/src/{payment,checkout,ordering}.ts) under `alchemy dev`, against
// Tempo's testnet, Coinbase CDP's facilitator on Base Sepolia and Stripe in test mode. Every other suite pays through
// the dev seam (`devPay`); this one is the rails themselves:
//
// 1. A consented quote's `order` answers JSON-RPC 402 offering MPP and x402 at the sandbox's 1¢ (the quote shows the
//    wallet price, 3% under the card price); `POST /v1/orders` answers 402 with both PAYMENT-REQUIRED and
//    WWW-Authenticate: Payment.
// 2. An x402 client signs the challenge's `accepts` with a fresh Base Sepolia wallet: the credential is parsed, matched
//    and sent to the facilitator's verify, which refuses it for want of USDC (no faucet funds a wallet without a
//    person).
// 3. A fresh account funded by Tempo's testnet faucet pays it with mppx: the receipt is the order's payment, at the
//    wallet price, and the order is placed. Ordering it again answers the same order, with no challenge and no second
//    payment.
// 4. A card payment on the quote's page (Stripe's Embedded Checkout, test card 4242, in Playwright) places the order;
//    another open tab follows it; Stripe itself delivers the session's checkout.session.completed through the named
//    tunnel; a signed checkout.session.completed webhook is applied once (a forged one refused); one payment-received
//    email; the session's line items list each test and sum to the card price.
// 5. A card by Stripe shared payment token over MPP (method `stripe`), a test SPT minted with Stripe's test helper:
//    `order`'s 402 offers it at the card price; an SPT capped a cent under the total is refused and charges nothing;
//    one capped at the total pays it, as one PaymentIntent of exactly the card price, kept as a card payment; the
//    same credential again charges nothing (the same quote answers its order, another quote refuses it), nor does
//    the spent SPT under a fresh challenge; cancel_order refunds that PaymentIntent.
//
//   bun run e2e:payments
//
// Starts `alchemy dev` (stage dev-bloodwork, :8710) unless it's up; needs the root .env's Junction sandbox key and
// Stripe test keys, and the internet. SPTs are offered with BLOODWORK_STRIPE_PROFILE_ID (the test-mode account's
// profile_test_…), else Stripe's documented test seller profile; a stack already up without either offers none, and 5
// fails. Runs the named tunnel's connector (`tunnel`, so `deploy:tunnel` once): the .env's Stripe sandbox sends its
// webhooks to dev.bloodwork.sh, and the run refuses to start until one reaches the stack through it.
//
// Artifacts (MCP transcript, challenges, Stripe's line items, screenshots, summary.md) in
// .e2e/<timestamp>/bloodwork-payments/.

import { x402Client } from "@x402/core/client"
import { decodePaymentRequiredHeader } from "@x402/core/http"
import type { PaymentRequired } from "@x402/core/types"
import { toClientEvmSigner } from "@x402/evm"
import { ExactEvmScheme } from "@x402/evm/exact/client"
import { Challenge, Credential } from "mppx"
import { stripe, tempo } from "mppx/client"
import { chromium, type Frame, type Locator, type Page } from "playwright"
import { createClient, http } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { tempoModerato } from "viem/chains"
import { Actions } from "viem/tempo"
import {
  artifacts,
  capturedEmails,
  d1,
  mcpClient,
  type RpcError,
  SANDBOX_CHARGE_CENTS,
  shapesChecked,
  startStack
} from "./bloodwork-artifacts.ts"
import { check, type Json, section } from "./harness.ts"
import { spawnOwned } from "./owned.ts"
import { stripeFor } from "./stripe.ts"

const { api: stripeApi, signature: stripeSignature } = stripeFor("BLOODWORK")

const BASE = "http://localhost:8710"

/** The "Bloodwork Testnet Recipient" (apps/bloodwork/bindings.ts), which both rails pay under `alchemy dev`. */
const TESTNET_WALLET = "0x7629d6E1Fc8659639DF2D8A3C037Fa4E6685a496"

/** Stripe's test seller profile (docs.stripe.com/agentic-commerce/concepts/shared-payment-tokens, the agent's side). */
const STRIPE_TEST_SELLER_PROFILE = "profile_test_61TU90nIeGjU7NNVXA6TU90m7ISQWsBxpcx9lASWWXTk"

const PROFILE = process.env.BLOODWORK_STRIPE_PROFILE_ID || STRIPE_TEST_SELLER_PROFILE

/** A test SPT for Visa 4242 on our test-mode account (Stripe's test helper, at the SPT preview's API version). */
const mintSpt = async (maxCents: number, expiresAt: number) => {
  const secret = process.env.BLOODWORK_STRIPE_SECRET_KEY ?? ""

  if (!secret.startsWith("sk_test_")) throw new Error("SPTs are minted in test mode only")

  const response = await fetch("https://api.stripe.com/v1/test_helpers/shared_payment/granted_tokens", {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "stripe-version": "2026-09-30.preview",
      "content-type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      payment_method: "pm_card_visa",
      "usage_limits[currency]": "usd",
      "usage_limits[max_amount]": String(maxCents),
      "usage_limits[expires_at]": String(expiresAt)
    })
  })

  const body = (await response.json()) as { id?: string; error?: { message?: string } }

  if (!response.ok || !body.id) throw new Error(`Stripe's SPT test helper: ${body.error?.message ?? response.status}`)

  return body.id
}

/** The named tunnel's webhook URL (apps/bloodwork/tunnel.run.ts): the only way Stripe's own deliveries reach the stack. */
const TUNNEL_WEBHOOK = "https://dev.bloodwork.sh/webhooks/stripe"

/** The tunnel's connector, once the Stripe sandbox has an endpoint there and an unsigned POST through it answers our 400. */
const startTunnel = async () => {
  const { data: endpoints } = await stripeApi("GET", "webhook_endpoints", { limit: 100 })

  if (!endpoints.some((e: Json) => e.url === TUNNEL_WEBHOOK && e.status === "enabled"))
    throw new Error(`the .env's Stripe sandbox has no enabled webhook endpoint at ${TUNNEL_WEBHOOK}`)

  const connector = spawnOwned("bun", ["apps/bloodwork/scripts/tunnel.ts"], { stdio: ["ignore", "ignore", "pipe"] })
  let log = ""
  let exited = false
  connector.stderr?.on("data", (chunk) => (log = (log + chunk).slice(-2000)))
  connector.on("exit", () => (exited = true))

  for (let attempt = 0; attempt < 60 && !exited; attempt++) {
    const reached = await fetch(TUNNEL_WEBHOOK, { method: "POST", body: "{}" }).catch(() => undefined)

    if (reached?.status === 400) return
    await Bun.sleep(1000)
  }

  throw new Error(`${TUNNEL_WEBHOOK} never reached the stack through the tunnel:\n${log}`)
}

/** The id of the session's checkout.session.completed once Stripe has delivered it to every endpoint, within a minute. */
const deliveredByStripe = async (sessionId: string) => {
  for (let attempt = 0; attempt < 30; attempt++) {
    const { data } = await stripeApi("GET", "events", { type: "checkout.session.completed", limit: 20 })
    const event = data.find((e: Json) => e.data.object.id === sessionId)

    if (event?.pending_webhooks === 0) return event.id as string
    await Bun.sleep(2000)
  }

  return undefined
}

const { facts, save, finish } = await artifacts("bloodwork-payments")

const { transcript, rpc, answer, email, orderStatus, shapes } = mcpClient({
  clientCapabilities: {},
  mailMs: 20_000,
  untilMs: 60_000
})

/** A tools/call's JSON-RPC message: its result, or its error (order's 402). */
const callRaw = (name: string, args: Record<string, unknown>, meta: Record<string, unknown> = {}) =>
  rpc("tools/call", { name, arguments: args, _meta: meta }, name)

/** An x402 client for `account` with spend controls off: the default caps a payment at $1, and a blood test costs more. */
const x402ClientFor = (account: ReturnType<typeof privateKeyToAccount>) =>
  x402Client.fromConfig({
    schemes: [{ network: "eip155:84532", client: new ExactEvmScheme(toClientEvmSigner(account)) }],
    spendControls: false
  })

/**
 * Closes every window Link opens (its "pay with Link" or save-my-information flow), which would cover the card form
 * until it closed.
 */
const closeLinkWindows = (page: Page) =>
  page.context().on("page", (opened) => {
    opened.close().catch(() => {})
  })

/**
 * Unticks Link's save-my-information box (saving to Link needs a phone number). The box moves while Link's form animates
 * in, so a click can miss: it's clicked until it's off.
 */
const untickLinkSave = async (remember: Locator) => {
  for (let i = 0; i < 20 && (await remember.isChecked()); i++) {
    await remember.click().catch(() => {})
    await Bun.sleep(300)
  }

  if (await remember.isChecked()) throw new Error("Link's save-my-information box stayed on")
}

const wallet = (cardCents: number) => Math.floor((cardCents * 97 + 50) / 100)

let patients = 0

/**
 * A quote for ApoB + HbA1c in Austin with a time picked (a few hours out, not the first: the sandbox's earliest times
 * can pass while the test runs), consented through its emailed link.
 */
const consentedQuote = async () => {
  patients += 1

  const patient = {
    first_name: "Ada",
    last_name: "Lovelace",
    dob: "1985-12-10",
    sex: "female",
    email: `ada.payments.${Date.now()}.${patients}@example.com`,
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

  const slotted = await answer("quote", {
    quote_id: quoted.quote_id,
    slot: { lab: quoted.lab, site_code: site.site_code, booking_key: time.booking_key }
  })

  const mail = await email(`/q/${quoted.quote_id}?t=`)
  const link = mail.text.match(/http:\/\/localhost:8710\/q\/q_[0-9a-f]{32}\?t=[\w.-]+/)![0]
  const token = new URL(link).searchParams.get("t")!
  await fetch(link)

  const form = new URLSearchParams({
    t: token,
    "hipaa-authorization": "on",
    "telehealth-informed-consent": "on",
    "terms-of-use": "on",
    results: "on"
  })

  const consented = await fetch(`${BASE}/q/${quoted.quote_id}/consent`, {
    method: "POST",
    body: form,
    redirect: "manual"
  })

  if (consented.status !== 200) throw new Error(`consent answered ${consented.status}`)

  return { quote: slotted, link }
}

// ── the run ───────────────────────────────────────────────────────────────────

const stop = await startStack({ BLOODWORK_STRIPE_PROFILE_ID: PROFILE })

await startTunnel()

const browser = await chromium.launch()

try {
  section("bloodwork-payments")
  let walletQuote: Json = {}
  let challenge: RpcError | undefined
  let walletOrder: Json = {}

  await check(
    "1. order answers JSON-RPC -32042 offering MPP and x402, both at the wallet price (3% under card)",
    async (c) => {
      walletQuote = (await consentedQuote()).quote
      const message = await callRaw("order", { quote_id: walletQuote.quote_id })
      challenge = message.error
      await save("challenge-mcp.json", message)
      c.expect(
        challenge?.code === -32042 && challenge.data.httpStatus === 402,
        `error ${JSON.stringify(message).slice(0, 300)}`
      )
      const data = challenge!.data
      const cardCents = walletQuote.price.card_cents as number
      const walletCents = walletQuote.price.wallet_cents as number
      c.expect(walletCents === wallet(cardCents), `wallet ${walletCents}, card ${cardCents}`)
      const x402 = data.x402?.accepts?.[0]
      c.expect(data.x402?.x402Version === 2 && x402?.network === "eip155:84532", `x402 ${JSON.stringify(x402)}`)
      c.expect(x402?.amount === String(SANDBOX_CHARGE_CENTS * 10_000), `x402 amount ${x402?.amount}, not 1¢`)
      c.expect(x402?.payTo.toLowerCase() === TESTNET_WALLET.toLowerCase(), `x402 pays ${x402?.payTo}`)
      const mpp = Challenge.Schema.parse(data.challenges?.[0])
      c.expect(mpp.method === "tempo" && mpp.intent === "charge", `mpp ${mpp.method}.${mpp.intent}`)
      const mppAmount = (mpp.request as { amount: string }).amount
      c.expect(Number(mppAmount) / 10 ** 6 === SANDBOX_CHARGE_CENTS / 100, `mpp amount ${mppAmount}`)
      facts.push(
        `Challenge for ${walletQuote.quote_id}: card $${(cardCents / 100).toFixed(2)}, wallet $${(walletCents / 100).toFixed(2)}; x402 ${x402.amount} USDC units on ${x402.network} to ${x402.payTo}; MPP ${mpp.method}.${mpp.intent} ${mppAmount} base units`
      )
    }
  )

  await check("1. POST /v1/orders answers 402 with PAYMENT-REQUIRED and WWW-Authenticate: Payment", async (c) => {
    const response = await fetch(`${BASE}/v1/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quote_id: walletQuote.quote_id })
    })

    const required = response.headers.get("payment-required")
    const authenticate = response.headers.get("www-authenticate") ?? ""
    c.expect(response.status === 402, `status ${response.status}`)
    c.expect(/^Payment /.test(authenticate), `WWW-Authenticate ${authenticate.slice(0, 80)}`)
    const decoded = decodePaymentRequiredHeader(required ?? "")
    c.expect(decoded.accepts[0]?.amount === String(SANDBOX_CHARGE_CENTS * 10_000), "x402 amount")

    const body = (await response.json()) as {
      message?: string
      refusedBy?: string | null
      data?: { accepts?: unknown; challenges?: unknown }
    }

    c.expect(
      body.message === "Payment required" &&
        body.refusedBy === null &&
        Boolean(body.data?.accepts && body.data.challenges),
      "the body"
    )
    await save("challenge-http.json", { status: response.status, authenticate, paymentRequired: decoded, body })
  })

  await check(
    "2. an x402 credential is parsed, matched and verified by the facilitator (unfunded: refused as x402's isError result)",
    async (c) => {
      const account = privateKeyToAccount(generatePrivateKey())
      const client = x402ClientFor(account)

      const payload = await client.createPaymentPayload(challenge!.data.x402 as PaymentRequired)
      await save("x402-payload.json", payload)
      const message = await callRaw("order", { quote_id: walletQuote.quote_id }, { "x402/payment": payload })
      await save("x402-refused.json", message)
      const refused = message.result
      c.expect(
        refused?.isError && refused.structuredContent?.accepts,
        `answered ${JSON.stringify(message).slice(0, 300)}`
      )
      c.expect(
        refused.content?.[0]?.text === JSON.stringify(refused.structuredContent),
        "the text isn't the PaymentRequired"
      )
      const reason = String(refused.structuredContent.error ?? "")
      c.expect(/x402: /.test(reason) && !/malformed|doesn't match/.test(reason), reason)
      c.note(reason)
      facts.push(`x402 from unfunded ${account.address}: ${reason}`)
    }
  )

  await check(
    "3. paid over MPP on Tempo's testnet, the receipt is the order's payment and the order is placed",
    async (c) => {
      const account = privateKeyToAccount(generatePrivateKey())
      await Actions.faucet.fundSync(createClient({ chain: tempoModerato, transport: http() }), { account })
      const method = tempo.charge({ account })
      const mpp = Challenge.from(Challenge.Schema.parse(challenge!.data.challenges[0]), { methods: [method] })
      const credential = Credential.deserialize(await method.createCredential({ challenge: mpp, context: {} }))

      const message = await callRaw(
        "order",
        { quote_id: walletQuote.quote_id },
        { "org.paymentauth/credential": credential }
      )

      await save("order-mpp.json", message)
      c.expect(message.result && !message.result.isError, `answered ${JSON.stringify(message).slice(0, 400)}`)
      walletOrder = message.result!.structuredContent!
      const receipt = message.result!._meta?.["org.paymentauth/receipt"] as { reference?: string } | undefined
      c.expect(walletOrder.order.payment.rail === "mpp", `payment ${JSON.stringify(walletOrder.order.payment)}`)
      c.expect(receipt?.reference === walletOrder.order.payment.reference, "the receipt isn't the order's payment")
      c.expect(walletOrder.order.payment.amount_cents === SANDBOX_CHARGE_CENTS, "charged the sandbox's 1¢")
      const ordered = await orderStatus(walletQuote.quote_id, "ordered")
      facts.push(
        `MPP: ${walletQuote.quote_id} paid ${walletOrder.order.payment.amount} in ${walletOrder.order.payment.reference} from ${walletOrder.order.payment.payer}; order ${ordered.order.status}`
      )
    }
  )

  await check("3. ordering the same quote again answers the same order, without a challenge or a charge", async (c) => {
    const again = await callRaw("order", { quote_id: walletQuote.quote_id })
    c.expect(again.result && !again.result.isError && !again.error, `answered ${JSON.stringify(again).slice(0, 300)}`)
    const view = again.result!.structuredContent!
    c.expect(view.order.payment.reference === walletOrder.order.payment.reference, "a different payment")
    c.expect(!again.result!._meta?.["org.paymentauth/receipt"], "a second receipt")

    const http = await fetch(`${BASE}/v1/orders`, {
      method: "POST",
      body: JSON.stringify({ quote_id: walletQuote.quote_id })
    })

    c.expect(http.status === 200, `HTTP answered ${http.status}`)
    const rows = await d1<{ quote_id: string }>("SELECT quote_id FROM orders WHERE quote_id = ?", walletQuote.quote_id)
    c.expect(rows.length === 1, `${rows.length} order rows`)
    facts.push(
      `Repeat order of ${walletQuote.quote_id}: same payment ${view.order.payment.reference}, HTTP 200, no 402`
    )
  })

  await check(
    "4. a card payment on the quote's page (Embedded Checkout, 4242) places the order; another open tab follows it; Stripe delivers its webhook through the tunnel; one payment-received email; the receipt itemises each test",
    async (c) => {
      const { quote, link } = await consentedQuote()
      const page = await browser.newPage({ viewport: { width: 1000, height: 1100 } })
      const watcher = await browser.newPage({ viewport: { width: 390, height: 900 } })
      await watcher.goto(link)
      closeLinkWindows(page)

      const logged: Array<string> = []
      page.on("console", (m) => logged.push(`${m.type()}: ${m.text()}`))
      page.on("requestfailed", (r) => logged.push(`failed: ${r.url()} ${r.failure()?.errorText}`))

      try {
        await page.goto(link)

        const inFrames = async (find: (frame: Frame) => Locator) => {
          const until = Date.now() + 45_000

          while (Date.now() < until) {
            for (const frame of page.frames()) {
              const found = find(frame).first()

              if ((await found.count()) > 0 && (await found.isVisible())) return found
            }

            await Bun.sleep(250)
          }

          await save("page-checkout-missing.png", await page.screenshot({ fullPage: true }))
          await save("page-checkout-console.txt", logged.join("\n"))
          throw new Error("Stripe's checkout has no such field")
        }

        await (await inFrames((f) => f.getByLabel(/Card number/i))).fill("4242424242424242")
        await save("page-checkout.png", await page.screenshot({ fullPage: true }))
        await (await inFrames((f) => f.getByLabel(/Expiration/i))).fill("12 / 34")
        await (await inFrames((f) => f.getByLabel(/Security code|CVC/i))).fill("123")
        await (await inFrames((f) => f.getByLabel(/Name on card|Cardholder name/i))).fill("Ada Lovelace")
        const zip = await inFrames((f) => f.getByLabel(/ZIP|Postal/i)).catch(() => undefined)
        await zip?.fill("78701")
        const remember = await inFrames((f) => f.getByLabel(/Save my information/i)).catch(() => undefined)

        if (remember) await untickLinkSave(remember)

        await save("page-checkout-filled.png", await page.screenshot({ fullPage: true }))

        for (let i = 0; i < 4 && !page.url().endsWith("#payment"); i++) {
          await (await inFrames((f) => f.getByRole("button", { name: "Pay", exact: true }))).click().catch(() => {})
          await page.waitForURL(/#payment$/, { timeout: 25_000 }).catch(() => {})
        }

        await page.waitForSelector("#payment-status", { timeout: 20_000 })
        await save("page-paid.png", await page.screenshot({ fullPage: true }))
        c.expect(/Paid \$/.test((await page.textContent("#payment-status")) ?? ""), "the page doesn't show it paid")

        const followed = await watcher
          .waitForSelector("#payment-status", { timeout: 8_000 })
          .then(() => true)
          .catch(() => false)

        await save("page-paid-other-tab.png", await watcher.screenshot({ fullPage: true }))
        c.expect(followed, "the other open tab didn't show the payment within 8 s")
      } finally {
        await Promise.all([page.close(), watcher.close()])
      }

      const paid = await answer("get_order", { quote_id: quote.quote_id })
      c.expect(
        paid.order?.payment.rail === "card" && /^pi_/.test(paid.order.payment.reference),
        JSON.stringify(paid.order)
      )
      c.expect(paid.order.payment.amount_cents === quote.price.card_cents, `charged ${paid.order.payment.amount_cents}`)
      const intent = paid.order.payment.reference as string
      const sessions = await stripeApi("GET", "checkout/sessions", { payment_intent: intent })
      const session = sessions.data[0]
      c.expect(session.ui_mode === "embedded_page", `ui_mode ${session.ui_mode}`)
      const items = await stripeApi("GET", `checkout/sessions/${session.id}/line_items`, { limit: 100 })
      const lines = items.data.map((l: Json) => ({ name: l.description, amount: l.amount_total }))
      await save("stripe-line-items.json", lines)
      const names = quote.tests.map((t: Json) => t.name)
      c.expect(
        lines.length === names.length && names.every((n: string) => lines.some((l: Json) => l.name === n)),
        JSON.stringify(lines)
      )
      const sum = lines.reduce((total: number, l: Json) => total + l.amount, 0)
      c.expect(sum === quote.price.card_cents, `lines sum to ${sum}, card ${quote.price.card_cents}`)

      const stripeEvent = await deliveredByStripe(session.id)
      c.expect(stripeEvent !== undefined, `Stripe never delivered ${session.id}'s checkout.session.completed`)

      const event = JSON.stringify({
        id: "evt_e2e",
        type: "checkout.session.completed",
        data: { object: { id: session.id } }
      })

      const delivered = await fetch(`${BASE}/webhooks/stripe`, {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": stripeSignature(event) },
        body: event
      })

      const outcome = await delivered.json()
      c.expect(
        delivered.status === 200 && outcome.outcome === "applied",
        `webhook ${delivered.status} ${JSON.stringify(outcome)}`
      )

      const forged = await fetch(`${BASE}/webhooks/stripe`, {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": stripeSignature(event, "whsec_forged") },
        body: event
      })

      c.expect(forged.status === 400, `a forged webhook answered ${forged.status}`)
      await orderStatus(quote.quote_id, "ordered")
      const paidMail = await capturedEmails("Payment received. We're booking", `/q/${quote.quote_id}`)
      await save("paid-email.txt", paidMail[0] ?? "")
      c.expect(
        paidMail.length === 1,
        `${paidMail.length} payment-received emails (the page's return and the webhook both settled it)`
      )
      facts.push(
        `Card: ${quote.quote_id} paid ${paid.order.payment.amount} (${intent}); Stripe session ${session.id} lines ${lines.map((l: Json) => `${l.name} $${(l.amount / 100).toFixed(2)}`).join(", ")} = $${(sum / 100).toFixed(2)}; Stripe delivered ${stripeEvent} through the tunnel`
      )
    }
  )
  // ── 5. a card by Stripe shared payment token ──────────────────────────────────

  const sptStarted = Math.floor(Date.now() / 1000) - 60
  let sptQuote: Json = {}
  let sptChallenge: Challenge.Challenge | undefined
  let sptCredential: Credential.Credential | undefined
  let sptOrder: Json = {}
  const minted: Array<{ spt: string; maxCents: number }> = []

  /** The SPT challenge among a 402's. */
  const stripeChallenge = (error: RpcError | undefined) =>
    (error?.data.challenges ?? [])
      .map((offered: unknown) => Challenge.Schema.parse(offered))
      .find((offered: Challenge.Challenge) => offered.method === "stripe" && offered.intent === "charge")

  /** A credential for `offered`, its SPT minted at the challenge's amount (less `shortCents`), or `spt` when given. */
  const sptCredentialFor = async (
    offered: Challenge.Challenge,
    options: { shortCents?: number; spt?: string } = {}
  ) => {
    const method = stripe.charge({
      paymentMethod: "pm_card_visa",
      createToken: async ({ amount, expiresAt }) => {
        if (options.spt) return options.spt
        const maxCents = Number(amount) - (options.shortCents ?? 0)
        const spt = await mintSpt(maxCents, expiresAt)
        minted.push({ spt, maxCents })

        return spt
      }
    })

    const challenge = Challenge.from(offered, { methods: [method] })

    return Credential.deserialize(await method.createCredential({ challenge, context: {} }))
  }

  /** Our test-mode account's PaymentIntents for an MPP challenge since the section started (mppx's metadata). */
  const intentsFor = async (challengeId: string) => {
    const listed = await stripeApi("GET", "payment_intents", { limit: 100, created: { gte: sptStarted } })

    return (listed.data as Array<Json>).filter((intent) => intent.metadata?.mpp_challenge_id === challengeId)
  }

  const succeeded = async (challengeId: string) =>
    (await intentsFor(challengeId)).filter((intent) => intent.status === "succeeded")

  await check(
    "5. order's 402 offers a card by SPT (MPP method stripe) at the card price, for our Stripe profile",
    async (c) => {
      sptQuote = (await consentedQuote()).quote
      const message = await callRaw("order", { quote_id: sptQuote.quote_id })
      await save("spt-challenge.json", message)
      sptChallenge = stripeChallenge(message.error)
      c.expect(Boolean(sptChallenge), `no stripe challenge in ${JSON.stringify(message).slice(0, 400)}`)

      const request = sptChallenge!.request as {
        amount: string
        currency: string
        methodDetails?: { networkId?: string; paymentMethodTypes?: Array<string> }
      }

      c.expect(
        request.amount === String(sptQuote.price.card_cents),
        `SPT amount ${request.amount}, card ${sptQuote.price.card_cents}`
      )
      c.expect(request.currency === "usd", `currency ${request.currency}`)
      c.expect(request.methodDetails?.networkId === PROFILE, `networkId ${request.methodDetails?.networkId}`)
      c.expect(request.methodDetails?.paymentMethodTypes?.join() === "card", "payment method types")
      const tempoOffer = Challenge.Schema.parse(message.error!.data.challenges[0])
      const tempoAmount = Number((tempoOffer.request as { amount: string }).amount) / 10 ** 6
      c.expect(
        tempoOffer.method === "tempo" && tempoAmount === SANDBOX_CHARGE_CENTS / 100,
        "Tempo still at the sandbox's 1¢"
      )
      const listed = await rpc("tools/list", {}, "tools/list")
      const described = (listed.result?.tools as Array<Json> | undefined)?.find((t) => t.name === "order")?.description
      c.expect(
        /Stripe shared payment token \(method `stripe`\)/.test(String(described)),
        "order's description doesn't name SPTs"
      )
      facts.push(`SPT challenge ${sptChallenge!.id} for ${sptQuote.quote_id}: ${request.amount}¢ usd to ${PROFILE}`)
    }
  )

  await check("5. an SPT capped a cent under the total is refused, with no order and no charge", async (c) => {
    const credential = await sptCredentialFor(sptChallenge!, { shortCents: 1 })

    const message = await callRaw(
      "order",
      { quote_id: sptQuote.quote_id },
      { "org.paymentauth/credential": credential }
    )

    await save("spt-under-limit.json", message)
    c.expect(message.error?.code === -32043, `answered ${JSON.stringify(message).slice(0, 400)}`)
    const rows = await d1<{ quote_id: string }>("SELECT quote_id FROM orders WHERE quote_id = ?", sptQuote.quote_id)
    c.expect(rows.length === 0, `${rows.length} order rows`)
    c.expect((await succeeded(sptChallenge!.id)).length === 0, "a PaymentIntent succeeded")
    c.note(String(message.error?.message))
    facts.push(`SPT capped at ${minted.at(-1)?.maxCents}¢: ${message.error?.code} ${message.error?.message}`)
  })

  await check(
    "5. an SPT capped at the total pays the order: one PaymentIntent of exactly the card price, kept as a card payment",
    async (c) => {
      sptCredential = await sptCredentialFor(sptChallenge!)

      const message = await callRaw(
        "order",
        { quote_id: sptQuote.quote_id },
        { "org.paymentauth/credential": sptCredential }
      )

      await save("order-spt.json", message)
      c.expect(message.result && !message.result.isError, `answered ${JSON.stringify(message).slice(0, 400)}`)
      sptOrder = message.result!.structuredContent!
      const payment = sptOrder.order.payment
      const receipt = message.result!._meta?.["org.paymentauth/receipt"] as { reference?: string; method?: string }
      c.expect(payment.rail === "card" && /^pi_/.test(payment.reference), `payment ${JSON.stringify(payment)}`)
      c.expect(
        receipt?.method === "stripe" && receipt.reference === payment.reference,
        `receipt ${JSON.stringify(receipt)}`
      )
      c.expect(payment.amount_cents === sptQuote.price.card_cents, `charged ${payment.amount_cents}`)
      const intents = await succeeded(sptChallenge!.id)
      await save("spt-payment-intents.json", intents)
      c.expect(intents.length === 1 && intents[0]!.id === payment.reference, `${intents.length} PaymentIntents`)
      c.expect(
        intents[0]!.amount === sptQuote.price.card_cents && intents[0]!.currency === "usd",
        "the intent's amount"
      )
      const ordered = await orderStatus(sptQuote.quote_id, "ordered")
      const paidMail = await capturedEmails("Payment received. We're booking", `/q/${sptQuote.quote_id}`)
      await save("spt-paid-email.txt", paidMail[0] ?? "")
      c.expect(paidMail.length === 1 && /by card/.test(paidMail[0] ?? ""), "the payment-received email says by card")
      facts.push(
        `SPT ${minted.at(-1)?.spt}: ${sptQuote.quote_id} paid ${payment.amount} in ${payment.reference}; order ${ordered.order.status}`
      )
    }
  )

  await check(
    "5. the same credential again charges nothing: the same quote answers its order, another quote refuses it, and the spent SPT is refused under a fresh challenge",
    async (c) => {
      const again = await callRaw(
        "order",
        { quote_id: sptQuote.quote_id },
        { "org.paymentauth/credential": sptCredential }
      )

      await save("spt-replay-same-quote.json", again)
      c.expect(again.result && !again.result.isError, `same quote answered ${JSON.stringify(again).slice(0, 300)}`)
      c.expect(
        again.result!.structuredContent!.order.payment.reference === sptOrder.order.payment.reference,
        "a new payment"
      )
      c.expect(!again.result!._meta?.["org.paymentauth/receipt"], "a second receipt")

      const other = (await consentedQuote()).quote

      const replayed = await callRaw(
        "order",
        { quote_id: other.quote_id },
        { "org.paymentauth/credential": sptCredential }
      )

      await save("spt-replay-other-quote.json", replayed)
      c.expect(replayed.error?.code === -32043, `another quote answered ${JSON.stringify(replayed).slice(0, 300)}`)

      const fresh = stripeChallenge((await callRaw("order", { quote_id: other.quote_id })).error)
      const spent = await sptCredentialFor(fresh!, { spt: minted.at(-1)!.spt })
      const reused = await callRaw("order", { quote_id: other.quote_id }, { "org.paymentauth/credential": spent })
      await save("spt-reused.json", reused)
      c.expect(reused.error?.code === -32043, `the spent SPT answered ${JSON.stringify(reused).slice(0, 300)}`)
      c.note(String(reused.error?.message))

      const rows = await d1<{ quote_id: string }>("SELECT quote_id FROM orders WHERE quote_id = ?", other.quote_id)
      c.expect(rows.length === 0, `${rows.length} order rows for ${other.quote_id}`)
      c.expect((await succeeded(sptChallenge!.id)).length === 1, "a second PaymentIntent for the paid challenge")
      c.expect((await succeeded(fresh!.id)).length === 0, "a PaymentIntent for the spent SPT")
      facts.push(
        `Replays: same quote, same payment; ${other.quote_id} refused (${replayed.error?.message}); spent SPT refused (${reused.error?.message})`
      )
    }
  )

  await check("5. cancel_order refunds the SPT's PaymentIntent in full", async (c) => {
    const cancelled = await answer("cancel_order", { quote_id: sptQuote.quote_id })
    await save("spt-cancel.json", cancelled)
    c.expect(
      cancelled.order.status === "cancelled" && cancelled.order.payment.refunded,
      JSON.stringify(cancelled.order)
    )
    const refunds = await stripeApi("GET", "refunds", { payment_intent: sptOrder.order.payment.reference })
    await save("spt-refunds.json", refunds.data)
    c.expect(refunds.data.length === 1, `${refunds.data.length} refunds`)
    c.expect(
      refunds.data[0].amount === sptQuote.price.card_cents && ["succeeded", "pending"].includes(refunds.data[0].status),
      `refund ${refunds.data[0].amount} ${refunds.data[0].status}`
    )
    facts.push(
      `Cancelled ${sptQuote.quote_id}: refund ${refunds.data[0].id} ${refunds.data[0].amount}¢ ${refunds.data[0].status}`
    )
  })

  await shapesChecked(shapes)
} finally {
  await browser.close()
  await save("mcp-transcript.json", transcript)
  stop()
}

await finish("What happened")
