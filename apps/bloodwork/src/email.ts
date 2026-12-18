// Patient email, sent from bloodwork.sh through the `EMAIL` send_email binding (`Email`; under `alchemy dev` it's written
// to .alchemy/local/email/ instead). Each message renders as plain text and as HTML in bloodwork.sh's look
// (src/emailLayout.ts): a heading that says what happened, then paragraphs and blocks. The order workflow's steps send
// from the pool, which binds the same sender (bindings.ts). Every email about the appointment carries it as an invite
// (src/calendar.ts): booked, moved (by reschedule or at the lab) and cancelled.
import { Clock, Config, Effect } from "effect"
import { Email as EmailBinding } from "effect-cf"
import { inviteAttachment } from "./calendar.ts"
import { LAB_NAMES, money } from "./catalog.ts"
import {
  appointment,
  type Block,
  button,
  checklist,
  code,
  type EmailContent,
  prompt,
  renderEmail,
  secondary,
  summary
} from "./emailLayout.ts"
import type { Appointment, Order } from "./orderStore.ts"
import type { Quote, Slot } from "./quotes.ts"
import { localTime } from "./time.ts"

export const SENDER = "hello@bloodwork.sh"

/** The `EMAIL` binding, as effect-cf sends through it. */
export class Email extends EmailBinding.Tag<Email>()("bloodwork/Email") {}

/** `Email` over the environment's `EMAIL` binding (the Worker's, or the pool's). */
export const EmailLayer = Email.layer({ binding: "EMAIL" })

const FASTING_NOTE = "Plan to fast before your draw: water only for 8 to 12 hours beforehand."

const MOVE_IT = "Need another time? Ask your agent to move it, or reply to this email."

const list = (names: ReadonlyArray<string>) =>
  names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

/** The quote's tests for a sentence: every name up to three, else the first two and how many more. */
export const tests = (quote: Pick<Quote, "markers">) => {
  const names = quote.markers.map((m) => m.name)

  return names.length <= 3 ? list(names) : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more tests`
}

interface Message extends EmailContent {
  readonly to: string
  readonly subject: string
  readonly attachments?: ReadonlyArray<{
    readonly filename: string
    readonly type: string
    readonly content: string | Uint8Array
  }>
}

/** bloodwork.sh runs in sandbox mode, and every subject says so, so an inbox never mistakes it for a real order. */
const send = Effect.fn("email.send")(function* (message: Message) {
  const subject = `[Sandbox] ${message.subject}`
  const { text, html } = renderEmail(message, subject)

  yield* (yield* Email).send({
    from: SENDER,
    to: message.to,
    subject,
    text,
    html,
    ...(message.attachments
      ? { attachments: message.attachments.map((a) => ({ ...a, disposition: "attachment" as const })) }
      : {})
  })
})

/** The quote's page, from the `ORIGIN` the Worker runs on. */
const quotePage = (quoteId: string) => Effect.map(Config.String("ORIGIN"), (origin) => `${origin}/q/${quoteId}`)

const address = (a: Appointment["address"]) =>
  `${a.line1}${a.line2 ? `, ${a.line2}` : ""}, ${a.city}, ${a.state} ${a.zip}`

const where = (appt: Appointment) => `${appt.site_name ?? "Patient service center"}, ${address(appt.address)}`

/** The booked appointment as a block, its time the same `localTime` the text and get_order show. */
const booked = (appt: Appointment) =>
  appointment({
    name: appt.site_name ?? "Patient service center",
    address: address(appt.address),
    start: appt.start,
    timezone: appt.timezone,
    local: localTime(appt.start, appt.timezone)
  })

/** The time the patient picked, before it's booked. */
const picked = (slot: Slot) =>
  appointment({
    name: slot.site_name,
    address: address(slot.address),
    start: slot.start,
    timezone: slot.timezone,
    local: localTime(slot.start, slot.timezone),
    title: "Your requested time"
  })

const checkIn = (appt: Appointment): ReadonlyArray<Block> =>
  appt.external_id ? [code("Check-in code", appt.external_id, "Give it at the front desk.")] : []

/** What to do before the draw and bring to it; `requisition` says where the requisition is. */
const beforeYouGo = (appt: Appointment, requisition: string) =>
  checklist("Before you go", [
    FASTING_NOTE,
    `Have ${requisition} on your phone in case the front desk asks for it. The lab already has your order.`,
    "Bring a photo ID.",
    ...(appt.external_id ? [`Give your check-in code, ${appt.external_id}, at the front desk.`] : [])
  ])

/** The line a patient pastes into their agent to go through results it may read. */
export const resultsPrompt = (quoteId: string) =>
  `My bloodwork.sh results for order ${quoteId} are ready. Pull them up and let's go through them together.`

/**
 * The quote's price as a receipt: each test and fee at its card price, then what came off it. `paid` is what was
 * charged and how; without it (consent, expiring), the card total, with the wallet price under it.
 */
const orderSummary = (quote: Quote, paid?: { readonly cents: number; readonly byCard: boolean }) => {
  const lines = quote.labs[quote.lab]?.lines ?? []
  const byCard = paid?.byCard ?? true

  const off = byCard ? [] : [{ name: "Wallet price, 3% less", cents: -(quote.card_cents - quote.wallet_cents) }]

  return summary({
    reference: quote.id,
    items:
      lines.length > 0
        ? lines.map((l) => ({ name: l.test ?? l.fee ?? "", ...(l.fee ? { detail: "Fee" } : {}), cents: l.card_cents }))
        : [{ name: list(quote.markers.map((m) => m.name)), detail: LAB_NAMES[quote.lab], cents: quote.card_cents }],
    adjustments: off.length > 0 ? [{ name: "Subtotal", cents: quote.card_cents }, ...off] : [],
    total: paid ? { name: "Paid", cents: paid.cents } : { name: "Total by card", cents: quote.card_cents },
    note: paid
      ? byCard
        ? "Paid by card."
        : "Paid in USDC from your agent's wallet."
      : `From your agent's wallet it's ${money(quote.wallet_cents)}, 3% less.`
  })
}

/** What an agent's revision changed in a quote: tests added or removed, the lab, the ZIP. */
const changes = (before: Quote, after: Quote) => {
  const had = new Set(before.markers.map((m) => m.name))
  const has = new Set(after.markers.map((m) => m.name))
  const added = after.markers.filter((m) => !had.has(m.name)).map((m) => m.name)
  const removed = before.markers.filter((m) => !has.has(m.name)).map((m) => m.name)

  return [
    ...(added.length > 0 ? [`added ${list(added)}`] : []),
    ...(removed.length > 0 ? [`removed ${list(removed)}`] : []),
    ...(before.lab !== after.lab ? [`moved it from ${LAB_NAMES[before.lab]} to ${LAB_NAMES[after.lab]}`] : []),
    ...(before.zip !== after.zip ? [`moved it from ZIP ${before.zip} to ${after.zip}`] : [])
  ]
}

/**
 * The consent email a new quote sends: what was set up, and the link that verifies the inbox and takes consent.
 * `before` is the consented quote an agent's revision priced higher, which withdrew that consent: the email then says
 * what changed and asks again at the new total.
 */
export const sendConsentEmail = (quote: Quote, link: string, before?: Quote) => {
  const lab = LAB_NAMES[quote.lab]
  const changed = before ? changes(before, quote) : []
  const [was, now] = [before && money(before.card_cents), money(quote.card_cents)]

  return send({
    to: quote.email,
    subject: before ? `Approve the new price of your blood test at ${lab}` : `Approve your blood test at ${lab}`,
    heading: before
      ? `Your blood test now costs ${now}, up from ${was}.`
      : `${quote.first_name}, your agent set up a blood test for you.`,
    body: [
      before
        ? `${changed.length > 0 ? `Your agent ${list(changed)}, and the` : "The lab's price changed, and the"} total by card rose from ${was} to ${now}. You consented to the lower price, so nothing is ordered or charged until you approve this one.`
        : `It's a blood test at ${lab}. Nothing is ordered or charged until you open the link, pick a time at a lab near you and give consent.`,
      orderSummary(quote),
      button(before ? "Review the new price" : "Review and consent", link)
    ],
    after: [
      `The link works for 24 hours. ${FASTING_NOTE}`,
      before
        ? "Don't want it at this price? Ignore this email and nothing is ordered."
        : "Didn't expect this email? Ignore it and nothing happens."
    ]
  })
}

/**
 * Once, a few hours before a quote nobody consented to expires (src/reminders.ts): the same consent link, signed
 * again. `hours` is how long it has left.
 */
export const sendExpiringEmail = (quote: Quote, link: string, hours: number) => {
  const lab = LAB_NAMES[quote.lab]

  return send({
    to: quote.email,
    subject: `Your blood test quote at ${lab} expires in ${hours} hours`,
    heading: `Your blood test quote expires in ${hours} hours.`,
    body: [
      `Your agent set up a blood test at ${lab} for ${tests(quote)}. Nothing is ordered or charged yet. To go ahead, open the link, pick a time and give consent before it expires.`,
      orderSummary(quote),
      button("Review and consent", link)
    ],
    after: [
      "Not interested? Ignore this email. The quote expires and nothing happens, and we won't email about it again."
    ]
  })
}

/** The appointment as an `invite.ics` for the patient's calendar, stamped now. */
const invite = (quote: Quote, appt: Appointment, method: "REQUEST" | "CANCEL") =>
  Effect.map(Clock.currentTimeMillis, (now) =>
    inviteAttachment(
      {
        method,
        appointment: appt,
        lab: LAB_NAMES[quote.lab],
        organizer: SENDER,
        attendee: { name: `${quote.first_name} ${quote.last_name}`, email: quote.email },
        description: [
          ...(appt.external_id ? [`Your code at the front desk: ${appt.external_id}.`] : []),
          "Bring a photo ID. Your requisition is in the email from bloodwork.sh, in case the front desk asks for it.",
          FASTING_NOTE
        ].join("\n")
      },
      now
    )
  )

/**
 * As soon as payment settles (once per order), the receipt: what was paid for, line by line, the time picked (not yet
 * booked), and what happens next. Booking follows once the lab accepts the order, with its own email.
 */
export const sendPaidEmail = Effect.fn("email.sendPaidEmail")(function* (
  quote: Quote,
  amountCents: number,
  byCard: boolean
) {
  const lab = LAB_NAMES[quote.lab]
  const page = yield* quotePage(quote.id)

  return yield* send({
    to: quote.email,
    subject: `Payment received: we're booking your blood draw at ${lab}`,
    heading: "Payment received. We're booking your blood draw.",
    body: [
      `We received ${money(amountCents)} ${byCard ? "by card" : "from your agent's wallet"} for your blood test at ${lab}. Next we place your order with the lab and book your time.`,
      ...(quote.slot ? [picked(quote.slot)] : []),
      orderSummary(quote, { cents: amountCents, byCard }),
      button("See your order", page)
    ],
    after: [
      ...(quote.slot ? ["If that time is taken by the time we book, we take the closest open one."] : []),
      "Once your draw is booked, we email you the time, your check-in code and the requisition to bring.",
      FASTING_NOTE
    ]
  })
})

/** After the draw is booked: the time, the center, the patient's code and the requisition PDF to bring. */
export const sendRequisitionEmail = Effect.fn("email.sendRequisitionEmail")(function* (
  quote: Quote,
  appt: Appointment,
  requisition: Uint8Array,
  page: string
) {
  const lab = LAB_NAMES[quote.lab]
  const calendar = yield* invite(quote, appt, "REQUEST")

  return yield* send({
    to: quote.email,
    subject: `Your blood draw: ${localTime(appt.start, appt.timezone)} at ${lab}`,
    heading: "Your blood draw is booked.",
    body: [
      `${lab} has your order for ${tests(quote)}.${appt.changed ? " The time you picked was taken by the time we booked, so we took the closest open one." : ""}`,
      booked(appt),
      ...checkIn(appt),
      beforeYouGo(appt, "the attached requisition"),
      button("See your order", page)
    ],
    after: [MOVE_IT, "We email you when your results are ready."],
    attachments: [{ filename: `requisition-${quote.id}.pdf`, type: "application/pdf", content: requisition }, calendar]
  })
})

/**
 * Once, within a day of the draw (src/reminders.ts): the time, the center, the code, what to bring, and the
 * requisition behind its signed link.
 */
export const sendReminderEmail = (quote: Quote, appt: Appointment, requisition: string) => {
  const lab = LAB_NAMES[quote.lab]

  return send({
    to: quote.email,
    subject: `Reminder: your blood draw, ${localTime(appt.start, appt.timezone)}`,
    heading: "Your blood draw is coming up.",
    body: [
      `${lab} has you down for ${tests(quote)}.`,
      booked(appt),
      ...checkIn(appt),
      beforeYouGo(appt, "your requisition"),
      button("Open your requisition", requisition)
    ],
    after: [MOVE_IT]
  })
}

/** The appointment moved, through reschedule (`by` the agent) or at the lab: the new time, with the updated invite. */
export const sendMovedEmail = Effect.fn("email.sendMovedEmail")(function* (
  quote: Quote,
  appt: Appointment,
  by: "agent" | "lab"
) {
  const calendar = yield* invite(quote, appt, "REQUEST")

  return yield* send({
    to: quote.email,
    subject: `Your blood draw moved: ${localTime(appt.start, appt.timezone)}`,
    heading: by === "agent" ? "Your blood draw has a new time." : `${LAB_NAMES[quote.lab]} moved your blood draw.`,
    body: [
      "Here's the new time. The calendar invite attached replaces the old one.",
      booked(appt),
      ...checkIn(appt),
      beforeYouGo(appt, "the requisition we emailed you")
    ],
    after: [MOVE_IT],
    attachments: [calendar]
  })
})

/** The lab cancelled the appointment (a center closing, say) while the order stands: book another time. */
export const sendAppointmentCancelledEmail = Effect.fn("email.sendAppointmentCancelledEmail")(function* (
  quote: Quote,
  appt: Appointment
) {
  const lab = LAB_NAMES[quote.lab]
  const calendar = yield* invite(quote, appt, "CANCEL")

  return yield* send({
    to: quote.email,
    subject: "Your blood draw appointment was cancelled",
    heading: `${lab} cancelled your appointment.`,
    body: [
      `Your appointment on ${localTime(appt.start, appt.timezone)} at ${where(appt)} is off.`,
      "Your order and your requisition still stand, so all you need is a new time. Ask your agent to book one, or reply to this email and we'll help."
    ],
    attachments: [calendar]
  })
})

/** What happens to the money of an order that won't go ahead. */
const refundLine = (order: Order) =>
  order.payment_rail === "card"
    ? `We refunded ${money(order.amount_cents)} to your card. It can take 5 to 10 business days to show on your statement.`
    : `Your agent paid ${money(order.amount_cents)} from its wallet. A person on our team sends it back to the wallet it came from.`

/** The order workflow's compensation (orderSteps.ts `refundPayment`): the lab order failed, and the money goes back. */
export const sendOrderFailedEmail = (quote: Quote, order: Order) => {
  const lab = LAB_NAMES[quote.lab]

  return send({
    to: quote.email,
    subject: "We couldn't place your blood test order",
    heading: "We couldn't place your order.",
    body: [
      `Your order for ${tests(quote)} at ${lab} didn't go through, so no blood draw is booked.`,
      refundLine(order)
    ],
    after: ["Still want the test? Ask your agent for a new quote, or reply to this email and we'll help."]
  })
}

/**
 * After cancel_order: the order and the appointment are cancelled, and what happens to the money. `cancelInvite` is
 * false when the lab had already cancelled the appointment (its email took it off the calendar).
 */
export const sendCancellationEmail = Effect.fn("email.sendCancellationEmail")(function* (
  quote: Quote,
  order: Order,
  cancelInvite: boolean
) {
  const lab = LAB_NAMES[quote.lab]
  const calendar = order.appointment && cancelInvite ? yield* invite(quote, order.appointment, "CANCEL") : undefined

  return yield* send({
    to: quote.email,
    subject: "Your blood test is cancelled",
    heading: "Your blood test is cancelled.",
    body: [
      order.appointment && cancelInvite
        ? `Your order at ${lab} is cancelled, and so is your appointment on ${localTime(order.appointment.start, order.appointment.timezone)}.`
        : `Your order at ${lab} is cancelled.`,
      refundLine(order)
    ],
    after: ["Didn't ask for this? Reply to this email."],
    ...(calendar ? { attachments: [calendar] } : {})
  })
})

/**
 * Once final results are in: a link to the lab's report, which we fetch from Junction each time it's opened, then a
 * line to paste into the agent if it may read them, else the link (`share`, signed by the Worker: the pool sending
 * this has no signing secret) to the page that lets it (src/resultsShare.ts). No result is in the email itself.
 */
export const sendResultsEmail = (quote: Quote, link: string, share?: string) => {
  const lab = LAB_NAMES[quote.lab]

  return send({
    to: quote.email,
    subject: "Your blood test results are ready",
    heading: "Your results are ready.",
    body: [
      `${lab} sent your results for ${tests(quote)}. The button downloads the lab's report as a PDF.`,
      button("Download results", link, "&#8615;"),
      ...(quote.results_opt_in
        ? [prompt("Or, paste this to your agent", resultsPrompt(quote.id))]
        : share
          ? [
              "Your agent can't read these results, because you kept them private when you gave consent. Want to go through them together? Let it read the results of this order:",
              secondary("Let my agent read them", share)
            ]
          : [
              "Your agent can't read these results, because you kept them private when you gave consent. You can let it on your orders page, bloodwork.sh/orders."
            ])
    ],
    after: [
      "The link works for 90 days. Save the PDF to keep it.",
      "If a result needs urgent attention, the physician who signed your order calls you. For what your results mean for you, talk to your doctor."
    ]
  })
}

const longDay = (day: string) =>
  new Date(day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })

/** The sample reached the lab (the `drawn` signal, src/webhooks.ts): when the lab expects results, if it says. */
export const sendSampleReceivedEmail = Effect.fn("email.sendSampleReceivedEmail")(function* (
  quote: Quote,
  expectedOn: string | null
) {
  const lab = LAB_NAMES[quote.lab]
  const page = yield* quotePage(quote.id)

  return yield* send({
    to: quote.email,
    subject: "The lab has your blood sample",
    heading: `${lab} has your sample.`,
    body: [
      `Your sample for ${tests(quote)} is at the lab.${expectedOn ? ` ${lab} expects your results by ${longDay(expectedOn)}.` : ""}`,
      "We email you as soon as they're in.",
      button("See your order", page)
    ]
  })
})

/**
 * The results are taking longer: the lab's expected date moved later, or its worst-case date passed without them. No
 * result is in the email.
 */
export const sendDelayEmail = (
  quote: Quote,
  delay: { readonly late: false; readonly expected_on: string } | { readonly late: true; readonly drawn: boolean }
) => {
  const lab = LAB_NAMES[quote.lab]

  return send({
    to: quote.email,
    subject: "Your blood test results are taking longer",
    heading: "Your results are taking longer.",
    body: [
      ...(delay.late
        ? [
            `${lab} hasn't sent your results for ${tests(quote)} yet, and nearly all results are in by now. We're asking the lab where they are.`,
            ...(delay.drawn ? [] : ["If you haven't had your blood drawn yet, ignore this email."])
          ]
        : [
            `${lab} now expects your results for ${tests(quote)} by ${longDay(delay.expected_on)}, later than its first estimate.`
          ]),
      "We email you as soon as they're in."
    ],
    after: ["Questions? Reply to this email."]
  })
}

/** The orders page's link, asked for at bloodwork.sh/orders: the address's orders and quotes, for an hour. */
export const sendOrdersEmail = (to: string, link: string) =>
  send({
    to,
    subject: "Your bloodwork.sh orders",
    heading: "Here's the link to your orders.",
    body: [
      "You asked for it on bloodwork.sh/orders. The page lists your orders and quotes, turns your agent's access to your results on or off, and downloads everything we hold for this address.",
      button("See your orders", link)
    ],
    after: ["The link works for an hour.", "Didn't ask for it? Ignore this email. Nobody else has the link."]
  })
