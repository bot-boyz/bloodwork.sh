// `bun run email:preview [dir]`: every patient email (src/email.ts) rendered with sample data, each as
// `<name>.html` and `<name>.txt`, plus `index.html` (each email in a frame, its text beside it) and `emails.json` (each
// one's subject, attachments, and the facts its HTML and text must both carry, which e2e/bloodwork-email.ts checks).
// Each send runs with an `EMAIL` binding that captures the message instead of sending it; the `cloudflare:` modules
// effect-cf imports are stubbed with what it names. Default dir: .email-preview/.
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { ConfigProvider, Effect, Layer } from "effect"
import type { Email as EmailTypes } from "effect-cf"
import type { Email as EmailService } from "../src/email.ts"
import type { Appointment, Order } from "../src/orderStore.ts"
import type { Quote, Slot } from "../src/quotes.ts"

interface Sent {
  readonly subject: string
  readonly text: string
  readonly html: string
  readonly attachments?: ReadonlyArray<{ readonly filename: string }>
}

const sent: Array<Sent> = []

const ORIGIN = "https://bloodwork.sh"

/** What effect-cf's modules extend from `cloudflare:workers` and `cloudflare:workflows`, none of which a preview runs. */
class Stub {
  readonly stub = true
}

void Bun.plugin({
  name: "cloudflare-stub",
  setup(build) {
    build.module("cloudflare:workers", () => ({
      exports: {
        env: {},
        tracing: {},
        DurableObject: Stub,
        RpcStub: Stub,
        RpcTarget: Stub,
        WorkerEntrypoint: Stub,
        WorkflowEntrypoint: Stub
      },
      loader: "object"
    }))
    build.module("cloudflare:workflows", () => ({ exports: { NonRetryableError: Stub }, loader: "object" }))
  }
})

const { Email } = await import("effect-cf")

const E = await import("../src/email.ts")

const { localTime } = await import("../src/time.ts")

/** A `send_email` binding that captures each message instead of sending it. */
const capture: EmailTypes.EmailBinding = {
  send: (message: EmailMessage | EmailTypes.EmailMessageBuilder) => {
    // SAFETY: src/email.ts sends only messages with a subject, text, html and attachments.
    sent.push(message as Sent)

    return Promise.resolve({ messageId: `preview-${sent.length}` })
  }
}

/** The email client (validating each message, as the Worker's does) and `ORIGIN`, as the Worker gives them. */
const preview = Layer.mergeAll(
  Layer.succeed(E.Email)(Email.makeClient({ binding: "EMAIL" })(capture)),
  ConfigProvider.layer(ConfigProvider.fromUnknown({ ORIGIN }))
)

const address = { line1: "1700 4th St", line2: "Suite 120", city: "San Francisco", state: "CA", zip: "94158" }

const start = "2026-11-25T16:15:00.000Z"

const timezone = "America/Los_Angeles"

const local = localTime(start, timezone)

const id = "q_3f2a9c41d07b4e6e8a5f19c2b7d40e11"

const slot: Slot = {
  lab: "quest",
  site_code: "QSF120",
  site_name: "Quest Diagnostics Mission Bay",
  address,
  booking_key: "bk_1",
  start,
  local,
  timezone
}

const lines = [
  { test: "Lipid Panel", card_cents: 2890 },
  { test: "Hemoglobin A1c", card_cents: 2180 },
  { test: "Vitamin D, 25-Hydroxy", card_cents: 3340 },
  { fee: "Physician order review", card_cents: 850 },
  { fee: "Blood draw", card_cents: 600 }
]

const quote: Quote = {
  id,
  first_name: "Sam",
  last_name: "Rivera",
  dob: "1988-04-02",
  sex: "female",
  email: "sam@example.com",
  phone: "+14155550123",
  address,
  zip: "94158",
  radius_miles: 10,
  priced_state: "CA",
  markers: [{ name: "Lipid Panel" }, { name: "Hemoglobin A1c" }, { name: "Vitamin D, 25-Hydroxy" }],
  labs: { quest: { estimate_cents: 8780, card_cents: 9860, wallet_cents: 9564, nearby_slot: true, lines } },
  lab: "quest",
  lab_choice: "slot",
  not_offered: [],
  estimate_cents: 8780,
  card_cents: 9860,
  wallet_cents: 9564,
  slot,
  email_verified_at: "2026-11-21T17:00:00.000Z",
  consented_at: "2026-11-21T17:05:00.000Z",
  consents: null,
  results_opt_in: true,
  email_hash: null,
  created_at: "2026-11-21T16:55:00.000Z",
  updated_at: "2026-11-21T17:05:00.000Z",
  expires_at: "2026-11-22T17:05:00.000Z",
  contact_deleted_at: null
}

const unconsented: Quote = { ...quote, email_verified_at: null, consented_at: null, results_opt_in: null }

const eight: Quote = {
  ...quote,
  markers: ["Lipid Panel", "Hemoglobin A1c", "Vitamin D, 25-Hydroxy", "TSH", "Ferritin", "CMP", "CBC", "ApoB"].map(
    (name) => ({ name })
  )
}

/** The consented quote before the agent added a test, at the lower price. */
const cheaper: Quote = {
  ...quote,
  markers: quote.markers.slice(0, 2),
  card_cents: 6520,
  wallet_cents: 6324,
  labs: { quest: { estimate_cents: 5740, card_cents: 6520, wallet_cents: 6324, nearby_slot: true } }
}

const appointment: Appointment = {
  id: "appt_1",
  external_id: "QX7-4821",
  start,
  end: "2026-11-25T16:30:00.000Z",
  timezone,
  site_code: "QSF120",
  site_name: "Quest Diagnostics Mission Bay",
  address: { ...address, line2: address.line2 },
  changed: false
}

const order = (rail: Order["payment_rail"], cents: number): Order => ({
  quote_id: id,
  status: "booked",
  junction_user_id: "u_1",
  junction_order_id: "o_1",
  junction_order_transaction_id: null,
  junction_cancel_requested_at: null,
  appointment,
  payment_rail: rail,
  payment_id: rail === "card" ? "pi_1" : "0xabc",
  amount_cents: cents,
  payer: null,
  refund_id: null,
  refunded_at: null,
  final_result_at: null,
  tracking: null,
  created_at: "2026-11-21T17:10:00.000Z",
  updated_at: "2026-11-21T17:10:00.000Z"
})

const link = (path: string) => `${ORIGIN}${path}`

const consentLink = link(`/q/${id}?t=consent-token`)

const pdf = link(`/results/${id}.pdf?t=results-token`)

const share = link(`/results/${id}/share?t=share-token`)

const requisition = link(`/requisitions/${id}?t=requisition-token`)

const page = link(`/q/${id}`)

// The HTML writes the day out in full beside a calendar tile, the text as `local` does: the clock time is in both.
const place = ["Quest Diagnostics Mission Bay", "8:15 AM PST"]

const visit = [...place, "QX7-4821", "photo ID"]

/** Each email: its name, the send that renders it, and the facts its HTML and text must both carry. */
const emails: ReadonlyArray<
  readonly [string, () => Effect.Effect<void, unknown, EmailService>, ReadonlyArray<string>]
> = [
  ["consent", () => E.sendConsentEmail(unconsented, consentLink), ["$98.60", "$95.64", consentLink]],
  [
    "consent-price-rise",
    () => E.sendConsentEmail({ ...unconsented }, consentLink, cheaper),
    ["$98.60", "$65.20", "added Vitamin D, 25-Hydroxy", consentLink]
  ],
  ["expiring", () => E.sendExpiringEmail(unconsented, consentLink, 3), ["3 hours", "$98.60", consentLink]],
  ["paid-card", () => E.sendPaidEmail(quote, 9860, true), ["$98.60", ...place, page]],
  ["paid-wallet", () => E.sendPaidEmail(quote, 9564, false), ["$95.64", "USDC", page]],
  ["booked", () => E.sendRequisitionEmail(quote, appointment, new Uint8Array(), page), [...visit, page]],
  ["booked-8-tests", () => E.sendRequisitionEmail(eight, appointment, new Uint8Array(), page), ["6 more tests", page]],
  ["reminder", () => E.sendReminderEmail(quote, appointment, requisition), [...visit, requisition]],
  ["moved-agent", () => E.sendMovedEmail(quote, appointment, "agent"), visit],
  ["moved-lab", () => E.sendMovedEmail(quote, appointment, "lab"), visit],
  ["appointment-cancelled", () => E.sendAppointmentCancelledEmail(quote, appointment), place],
  ["sample-received", () => E.sendSampleReceivedEmail(quote, "2026-11-28"), ["Saturday, November 28", page]],
  [
    "delay-expected",
    () => E.sendDelayEmail(quote, { late: false, expected_on: "2026-12-02" }),
    ["Wednesday, December 2"]
  ],
  ["delay-late", () => E.sendDelayEmail(quote, { late: true, drawn: true }), ["asking the lab"]],
  ["results-shared", () => E.sendResultsEmail(quote, pdf, share), [pdf, E.resultsPrompt(id)]],
  ["results-private", () => E.sendResultsEmail({ ...quote, results_opt_in: false }, pdf, share), [pdf, share]],
  ["order-failed-card", () => E.sendOrderFailedEmail(quote, order("card", 9860)), ["$98.60", "refund"]],
  ["order-failed-wallet", () => E.sendOrderFailedEmail(quote, order("mpp", 9564)), ["$95.64", "wallet"]],
  ["cancelled-card", () => E.sendCancellationEmail(quote, order("card", 9860), true), ["$98.60", "8:15 AM PST"]],
  ["cancelled-wallet", () => E.sendCancellationEmail(quote, order("x402", 9564), true), ["$95.64", "wallet"]],
  [
    "orders-link",
    () => E.sendOrdersEmail(quote.email, link("/orders#t=orders-token")),
    [link("/orders#t=orders-token")]
  ]
]

const dir = resolve(process.argv[2] ?? resolve(import.meta.dir, "../../../.email-preview"))

await mkdir(dir, { recursive: true })

const manifest: Array<{
  name: string
  subject: string
  attachments: ReadonlyArray<string>
  facts: ReadonlyArray<string>
}> = []

for (const [name, send, facts] of emails) {
  const before = sent.length
  await Effect.runPromise(send().pipe(Effect.provide(preview)))
  const message = sent[before]

  if (!message || sent.length !== before + 1) throw new Error(`${name} sent ${sent.length - before} emails`)

  await writeFile(`${dir}/${name}.html`, message.html)
  await writeFile(`${dir}/${name}.txt`, message.text)
  manifest.push({
    name,
    subject: message.subject,
    attachments: (message.attachments ?? []).map((a) => a.filename),
    facts
  })
}

await writeFile(`${dir}/emails.json`, `${JSON.stringify(manifest, null, 2)}\n`)

const esc = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")

await writeFile(
  `${dir}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>bloodwork.sh emails</title>
<style>body{font:14px system-ui;margin:24px;background:#222;color:#eee}h2{font-size:15px}.row{display:flex;gap:16px;align-items:flex-start;margin-bottom:40px}iframe{width:640px;height:900px;border:0;background:#000}pre{white-space:pre-wrap;max-width:520px;font-size:12px}</style>
${manifest.map((m) => `<h2>${m.name}: ${esc(m.subject)}</h2><div class="row"><iframe src="${m.name}.html"></iframe><pre>${esc(sent[manifest.indexOf(m)]!.text)}</pre></div>`).join("\n")}`
)

console.log(`${manifest.length} emails in ${dir}`)
