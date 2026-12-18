// bloodwork's paid orders (apps/bloodwork/src/{ordering,orderSteps,reminders}.ts) under `alchemy dev`, against
// Junction's sandbox and Stripe in test mode. Orders are paid through the dev seam (`devPay`); the payment rails
// themselves are e2e/bloodwork-payments.ts:
//
// 1. A consented quote paid on the wallet rail: the order workflow places the Junction order, the dev seam simulates
//    `requisition_created`, the workflow books the slot (read back from Junction) and emails the patient the
//    requisition PDF and the appointment's calendar invite (read from the dev mail capture).
// 4. A consented quote paid by card (a real test-mode PaymentIntent) is placed.
// 5. reschedule moves the draw and emails the new time with the same event's invite updated; the dev seam cancels the
//    appointment as a lab would, so get_order reports it cancelled with find_slots + reschedule next and the patient
//    gets a CANCEL invite, and reschedule books a new one; cancel_order cancels the appointment and the order (read
//    back from Junction), refunds the card (read back from Stripe), emails the patient with the invite cancelled;
//    cancelling the wallet-paid order raises a staff incident to send it back.
// 6. The hourly cron within a day of the wallet order's draw (and 12 hours after booking) emails one reminder whose
//    requisition link serves the PDF; a second run sends none.
//
//   bun e2e/bloodwork-orders.ts
//
// Starts `alchemy dev` (stage dev-bloodwork, :8710) unless it's up; needs the root .env's Junction sandbox key and
// Stripe test keys, and the internet. Artifacts (MCP transcript, emails, the requisition PDF, the invites, summary.md)
// in .e2e/<timestamp>/bloodwork-orders/.

import { readdir, readFile, stat } from "node:fs/promises"
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { Junction, JunctionConfig, type JunctionError } from "../apps/bloodwork/src/junction.ts"
import {
  artifacts,
  capturedEmails,
  cron,
  d1,
  devPay,
  isPdf,
  MAIL,
  mcpClient,
  shapesChecked,
  startStack
} from "./bloodwork-artifacts.ts"
import { check, type Json, section } from "./harness.ts"
import { stripeFor } from "./stripe.ts"

const { api: stripeApi } = stripeFor("BLOODWORK")

const BASE = "http://localhost:8710"

const { facts, save, finish } = await artifacts("bloodwork-orders")

const { transcript, rpc, answer, email, orderStatus, shapes, until } = mcpClient({
  clientCapabilities: {},
  mailMs: 20_000,
  untilMs: 60_000
})

/**
 * Waits for an order's workflow run to end. cancel_order interrupts a run, whose compensations then read the order;
 * under alchemy dev the pool's workerd and the Worker's share one local SQLite file, and a read in one fails while the
 * other writes, so another order's steps wait for that run to end.
 */
const runEnded = (quoteId: string) =>
  until("the card order's run ended", async () => {
    const run = (await (await fetch(`${BASE}/dev/orders/${quoteId}`)).json()) as { _tag: string }

    return run._tag === "Running" ? undefined : run
  })

// ── MCP ───────────────────────────────────────────────────────────────────────

/** A tools/call's JSON-RPC message: its result, or its error. */
const callRaw = (name: string, args: Record<string, unknown>) => rpc("tools/call", { name, arguments: args }, name)

// ── Junction and mail ─────────────────────────────────────────────────────────

const junctionLayer = Junction.layer.pipe(Layer.provide(Layer.mergeAll(JunctionConfig.layer, FetchHttpClient.layer)))

const junction = <A>(f: (j: Junction["Service"]) => Effect.Effect<A, JunctionError>) =>
  Effect.runPromise(Effect.flatMap(Junction, f).pipe(Effect.provide(junctionLayer)))

/** The attachments written with the email at `mtime`, newest first (the dev capture names them by UUID). */
const attachmentsNear = async (mtime: number) => {
  const dir = `${MAIL}/attachment`

  const files = await Promise.all(
    (await readdir(dir).catch(() => [])).map(async (f) => ({ f, mtime: (await stat(`${dir}/${f}`)).mtimeMs }))
  )

  return Promise.all(
    files
      .filter((p) => Math.abs(p.mtime - mtime) < 5000)
      .toSorted((a, b) => b.mtime - a.mtime)
      .map(async (p) => new Uint8Array(await readFile(`${dir}/${p.f}`)))
  )
}

/** The requisition PDF attached to the email at `mtime`. */
const attachmentNear = async (mtime: number) => (await attachmentsNear(mtime)).find(isPdf)

/** The calendar invite attached to the email at `mtime`, unfolded (RFC 5545 §3.1). */
const inviteNear = async (mtime: number) => {
  const text = (await attachmentsNear(mtime))
    .map((bytes) => new TextDecoder().decode(bytes))
    .find((t) => t.startsWith("BEGIN:VCALENDAR"))

  return text?.replaceAll("\r\n ", "")
}

/** An unfolded invite's property, e.g. `UID` or `METHOD`. */
const icsField = (ics: string, name: string) => ics.match(new RegExp(`^${name}[:;]([^\\r\\n]*)`, "m"))?.[1]

// ── a consented quote ─────────────────────────────────────────────────────────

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
    email: `ada.orders.${Date.now()}.${patients}@example.com`,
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

const stop = await startStack()

try {
  section("bloodwork-orders")
  let walletQuote: Json = {}
  let walletOrder = { payment_id: "" }

  await check("tools/list: order, reschedule, cancel_order beside the quote tools", async (c) => {
    const message = await rpc("tools/list", {})
    const names = (message.result?.tools ?? []).map((t: { name: string }) => t.name)
    c.expect(
      ["order", "get_order", "reschedule", "cancel_order", "quote", "handoff"].every((n) => names.includes(n)),
      `tools: ${names.join(", ")}`
    )
  })

  await check("order refuses before consent, without a challenge", async (c) => {
    const quoted = await answer("quote", {
      patient: {
        first_name: "Grace",
        last_name: "Hopper",
        dob: "1980-01-01",
        sex: "female",
        email: `grace.orders.${Date.now()}@example.com`,
        phone: "+15125550100",
        address: { line1: "500 W 2nd St", city: "Austin", state: "TX", zip: "78701" }
      },
      tests: [{ quest: "5224", labcorp: "167015" }],
      radius_miles: 10
    })

    c.expect(
      quoted.next?.map((n: Json) => n.tool).join() === "handoff,get_order",
      `quote's next ${JSON.stringify(quoted.next)}`
    )
    const message = await callRaw("order", { quote_id: quoted.quote_id })
    await save("order-before-consent.json", message)
    c.expect(message.result?.isError === true, `answered ${JSON.stringify(message).slice(0, 300)}`)
    const error = message.result?.structuredContent?.error
    c.expect(error?.code === "consent_missing" && error.retryable === false, `error ${JSON.stringify(error)}`)
    c.expect(error.details.page_url === `${BASE}/q/${quoted.quote_id}`, `details ${JSON.stringify(error.details)}`)
    c.expect(
      message.result.structuredContent.next?.map((n: Json) => n.tool).join() === "handoff,get_order" &&
        message.result.structuredContent.next[0].args.quote_id === quoted.quote_id,
      `next ${JSON.stringify(message.result.structuredContent.next)}`
    )
    c.expect(
      message.result.content[0].text === `${error.message} ${error.guidance}`,
      `text ${message.result.content[0].text}`
    )
    c.note(message.result?.content[0]?.text ?? "")
  })

  await check("order with malformed arguments is an invalid_arguments tool error, not JSON-RPC -32602", async (c) => {
    const message = await callRaw("order", { quote_id: "q_nope" })
    c.expect(!message.error && message.result?.isError === true, `answered ${JSON.stringify(message).slice(0, 300)}`)
    const error = message.result.structuredContent.error
    c.expect(
      error.code === "invalid_arguments" && error.details.issues.some((i: Json) => i.path.join(".") === "quote_id"),
      JSON.stringify(error)
    )
    c.note(message.result.content[0].text)
  })

  await check(
    "1. a paid order (the dev seam) is placed, booked in Junction's sandbox and the requisition emailed",
    async (c) => {
      walletQuote = (await consentedQuote()).quote
      walletOrder = await devPay(walletQuote.quote_id, "mpp")
      const ordered = await orderStatus(walletQuote.quote_id, "ordered")

      const [row] = await d1<{ junction_order_id: string; junction_order_transaction_id: string | null }>(
        "SELECT junction_order_id, junction_order_transaction_id FROM orders WHERE quote_id = ?",
        walletQuote.quote_id
      )

      c.expect(row?.junction_order_id, "no Junction order id")
      c.expect(row?.junction_order_transaction_id, "no Junction order transaction id")
      const simulated = await fetch(`${BASE}/dev/orders/${walletQuote.quote_id}/simulate`, { method: "POST" })
      c.expect(simulated.ok, `simulate ${simulated.status} ${await simulated.text()}`)
      const booked = await orderStatus(walletQuote.quote_id, "booked")
      await save("get-order-booked-mpp.json", booked)
      const appointment = booked.order.appointment
      const atJunction = await junction((j) => j.getAppointment(row!.junction_order_id))
      await save("junction-appointment-mpp.json", atJunction)
      c.expect(
        atJunction.id === appointment.id && atJunction.event_status === "scheduled",
        `Junction ${atJunction.event_status}`
      )
      c.expect(
        appointment.start === walletQuote.slot.start || appointment.changed,
        "booked another time without saying so"
      )

      const mail = await email(`Check-in code: ${appointment.external_id}`)
      await save("requisition-email.txt", mail.text)
      c.expect(
        mail.text.includes(appointment.local) && mail.text.includes("fast"),
        "the email lacks the time or fasting note"
      )
      const pdf = await attachmentNear(mail.mtime)
      c.expect(pdf && isPdf(pdf), "no requisition PDF attached")
      await save("requisition-attached.pdf", pdf!)
      const invite = await inviteNear(mail.mtime)
      c.expect(invite !== undefined, "no calendar invite attached")
      await save("requisition-invite.ics", invite!)
      c.expect(
        icsField(invite!, "METHOD") === "REQUEST" &&
          icsField(invite!, "UID") === `${appointment.id}@bloodwork.sh` &&
          icsField(invite!, "DTSTART") === new Date(appointment.start).toISOString().replaceAll(/[-:]|\.\d{3}/g, ""),
        `the invite doesn't match the appointment: ${invite}`
      )
      const linked = await fetch(booked.order.requisition_url)
      c.expect(
        linked.ok && linked.headers.get("content-type") === "application/pdf",
        `requisition link ${linked.status}`
      )

      const events = await d1<{ type: string }>(
        "SELECT type FROM quote_events WHERE quote_id = ? ORDER BY seq",
        walletQuote.quote_id
      )

      const types = events.map((e) => e.type)
      c.expect(types.includes("order.placed") && types.includes("appointment.booked"), types.join(", "))
      facts.push(
        `Wallet (dev seam): ${walletQuote.quote_id} paid in ${walletOrder.payment_id}; Junction order ${row!.junction_order_id} (${ordered.order.status} → booked); appointment ${appointment.id} ${appointment.local} at ${appointment.site_name}, code ${appointment.external_id}; requisition emailed (${pdf!.length} bytes PDF)`
      )
    }
  )

  await check(
    "6. the hourly cron emails one reminder within a day of the draw and 12 hours after booking (a fresher booking email stands in for it), with the requisition link",
    async (c) => {
      const appointment = (await answer("get_order", { quote_id: walletQuote.quote_id })).order.appointment
      const start = Date.parse(appointment.start)
      const hour = 3_600_000
      const at = Math.max(start - 23 * hour, Date.now() + 12.5 * hour)
      const needles = ["Your blood draw is coming up.", `/requisitions/${walletQuote.quote_id}?t=`]

      if (at >= start) {
        await cron(BASE, start - hour)
        c.expect(
          (await capturedEmails(...needles)).length === 0,
          "a reminder for a draw booked less than 12 hours ahead"
        )
        facts.push(`Reminder: ${appointment.local} was booked under 12.5 hours ahead, so none was sent`)

        return
      }

      await cron(BASE, at)
      await cron(BASE, at + hour)
      const sent = await capturedEmails(...needles)
      await save("reminder-email.txt", sent[0] ?? "")
      c.expect(sent.length === 1, `${sent.length} reminders`)
      c.expect(
        sent[0]!.includes(appointment.local) && sent[0]!.includes(`Check-in code: ${appointment.external_id}`),
        "the reminder lacks the time or the check-in code"
      )
      const link = /\/requisitions\/\S+/.exec(sent[0]!)![0]
      const pdf = await fetch(`${BASE}${link}`)
      c.expect(pdf.headers.get("content-type") === "application/pdf", `requisition link ${pdf.status}`)
      facts.push(
        `Reminder: one email for ${appointment.local} from the cron at ${new Date(at).toISOString()} and an hour later`
      )
    }
  )

  let cardQuote: Json = {}

  await check("4. a card-paid order (a test-mode PaymentIntent, through the dev seam) is placed", async (c) => {
    cardQuote = (await consentedQuote()).quote
    const paid = await devPay(cardQuote.quote_id, "card", cardQuote.price.card_cents)
    c.expect(paid.payment_id.startsWith("pi_"), JSON.stringify(paid))
    await orderStatus(cardQuote.quote_id, "ordered")
    facts.push(`Card (dev seam): ${cardQuote.quote_id} paid in ${paid.payment_id}`)
  })

  await check(
    "5. reschedule moves the draw (emailed with the invite updated); a lab-cancelled appointment is reported and rebooked; cancel_order cancels the appointment and the order at Junction, refunds the card, emails with the invite cancelled",
    async (c) => {
      await fetch(`${BASE}/dev/orders/${cardQuote.quote_id}/simulate`, { method: "POST" })
      const booked = await orderStatus(cardQuote.quote_id, "booked")

      const [row] = await d1<{ junction_order_id: string }>(
        "SELECT junction_order_id FROM orders WHERE quote_id = ?",
        cardQuote.quote_id
      )

      const site = booked.order.appointment.site_code

      const slots = await answer("find_slots", {
        zip: "78701",
        radius_miles: 10,
        lab: cardQuote.lab,
        times_per_site: 12
      })

      const other = slots.labs[0].sites
        .find((s: Json) => s.site_code === site)
        .times.find((t: Json) => t.start !== booked.order.appointment.start)

      const moved = await answer("reschedule", {
        quote_id: cardQuote.quote_id,
        slot: { site_code: site, booking_key: other.booking_key }
      })

      const atJunction = await junction((j) => j.getAppointment(row!.junction_order_id))
      c.expect(
        Date.parse(moved.order.appointment.start) === Date.parse(atJunction.start_at),
        `the moved time ${moved.order.appointment.start} isn't Junction's ${atJunction.start_at}`
      )
      c.expect(atJunction.start_at !== booked.order.appointment.start, "the appointment didn't move")
      const movedMail = await email("Your blood draw has a new time.")
      const movedInvite = await inviteNear(movedMail.mtime)
      await save("moved-email.txt", movedMail.text)
      await save("moved-invite.ics", movedInvite ?? "")
      c.expect(
        movedMail.text.includes(moved.order.appointment.local) &&
          icsField(movedInvite ?? "", "METHOD") === "REQUEST" &&
          icsField(movedInvite ?? "", "UID") === `${booked.order.appointment.id}@bloodwork.sh`,
        "the moved email lacks the new time or the same event's updated invite"
      )
      facts.push(
        `Reschedule: ${booked.order.appointment.local} → ${moved.order.appointment.local} (Junction ${atJunction.start_at}), emailed with the event updated`
      )

      const labCancel = await (
        await fetch(`${BASE}/dev/orders/${cardQuote.quote_id}/cancel-appointment`, { method: "POST" })
      ).json()

      c.expect(/appointment\.cancelled/.test(labCancel.answer), JSON.stringify(labCancel))

      const dropped = await answer("get_order", { quote_id: cardQuote.quote_id })
      await save("lab-cancelled.json", dropped)
      c.expect(
        dropped.order.status === "booked" &&
          dropped.order.appointment.cancelled === true &&
          dropped.next?.some((n: Json) => n.tool === "reschedule") &&
          dropped.next?.some((n: Json) => n.tool === "find_slots"),
        JSON.stringify({ appointment: dropped.order.appointment, next: dropped.next })
      )
      const cancelledMail = await email("cancelled your appointment.")
      const cancelInvite = await inviteNear(cancelledMail.mtime)
      await save("lab-cancelled-email.txt", cancelledMail.text)
      c.expect(
        icsField(cancelInvite ?? "", "METHOD") === "CANCEL" &&
          icsField(cancelInvite ?? "", "STATUS") === "CANCELLED" &&
          icsField(cancelInvite ?? "", "UID") === `${booked.order.appointment.id}@bloodwork.sh`,
        `the lab-cancelled email's invite doesn't cancel the event: ${cancelInvite}`
      )

      const reopened = await answer("find_slots", {
        zip: dropped.order.appointment.address.zip,
        radius_miles: 10,
        lab: cardQuote.lab,
        times_per_site: 12
      })

      const time = reopened.labs[0].sites[0]

      const rebooked = await answer("reschedule", {
        quote_id: cardQuote.quote_id,
        slot: { site_code: time.site_code, booking_key: time.times.at(-1).booking_key }
      })

      const afterRebook = await junction((j) => j.getAppointment(row!.junction_order_id))
      c.expect(
        rebooked.order.appointment.cancelled === false &&
          afterRebook.event_status === "scheduled" &&
          afterRebook.id === rebooked.order.appointment.id,
        `rebooked ${JSON.stringify(rebooked.order.appointment)}; Junction ${afterRebook.id} ${afterRebook.event_status}`
      )
      facts.push(
        `Lab cancelled ${booked.order.appointment.id}: get_order cancelled, next ${dropped.next.map((n: Json) => n.tool).join(" + ")}, CANCEL invite emailed; reschedule booked ${afterRebook.id} ${rebooked.order.appointment.local}`
      )

      const cancelled = await answer("cancel_order", { quote_id: cardQuote.quote_id })
      await save("cancel-card.json", cancelled)
      c.expect(
        cancelled.order.status === "cancelled" && cancelled.order.payment.refunded,
        JSON.stringify(cancelled.order)
      )
      const order = await junction((j) => j.getOrder(row!.junction_order_id))
      const appointment = await junction((j) => j.getAppointment(row!.junction_order_id))
      await save("junction-cancelled.json", { order, appointment })
      c.expect(
        order.last_event.status === "cancelled.walk_in_test.cancelled",
        `Junction order's last event ${order.last_event.status} (the sandbox leaves its top-level status as it was)`
      )
      c.expect(appointment.event_status === "cancelled", `Junction appointment ${appointment.event_status}`)

      const refunds = await stripeApi("GET", "refunds", {
        payment_intent: cardQuote.order?.payment?.reference ?? booked.order.payment.reference
      })

      c.expect(
        refunds.data[0]?.status === "succeeded" || refunds.data[0]?.status === "pending",
        `refund ${refunds.data[0]?.status}`
      )
      const mail = await email("Your blood test is cancelled.")
      c.expect(/cancelled/.test(mail.text) && /refunded/.test(mail.text), "no cancellation email")
      await save("cancellation-email.txt", mail.text)
      const cancelledInvite = await inviteNear(mail.mtime)
      c.expect(
        icsField(cancelledInvite ?? "", "METHOD") === "CANCEL" &&
          icsField(cancelledInvite ?? "", "UID") === `${rebooked.order.appointment.id}@bloodwork.sh`,
        `the cancellation email's invite doesn't cancel the rebooked event: ${cancelledInvite}`
      )
      const again = await callRaw("cancel_order", { quote_id: cardQuote.quote_id })
      c.expect(again.result?.isError === true, "a second cancel wasn't refused")
      c.expect(
        again.result.structuredContent.error.code === "order_locked" &&
          again.result.structuredContent.error.details.status === "cancelled",
        JSON.stringify(again.result.structuredContent)
      )

      const ours = await d1<{ kind: string }>("SELECT kind FROM incidents WHERE quote_id = ?", cardQuote.quote_id)
      c.expect(
        !ours.some((i) => i.kind === "junction_cancelled"),
        `Junction's webhook for our own cancellation raised an incident: ${JSON.stringify(ours)}`
      )

      await runEnded(cardQuote.quote_id)

      const labCancelled = await (
        await fetch(`${BASE}/dev/orders/${walletQuote.quote_id}/cancel-at-lab`, { method: "POST" })
      ).json()

      c.expect(/incident: cancelled/.test(labCancelled.answer), JSON.stringify(labCancelled))

      const walletCancelled = await answer("cancel_order", { quote_id: walletQuote.quote_id })
      c.expect(walletCancelled.order.status === "cancelled", JSON.stringify(walletCancelled.order))

      const incidents = await d1<{ kind: string; detail: string }>(
        "SELECT kind, detail FROM incidents WHERE quote_id = ?",
        walletQuote.quote_id
      )

      c.expect(
        incidents.some((i) => i.kind === "wallet_refund") && incidents.some((i) => i.kind === "junction_cancelled"),
        JSON.stringify(incidents)
      )
      facts.push(
        `Cancel (card): Junction order ${order.last_event.status}, appointment ${appointment.event_status}, Stripe refund ${refunds.data[0]?.id} ${refunds.data[0]?.status}`,
        `Cancel (MPP): incident ${incidents.map((i) => i.kind).join(", ")}: ${incidents[0]?.detail}`
      )
    }
  )
  await shapesChecked(shapes)
} finally {
  await save("mcp-transcript.json", transcript)
  stop()
}

await finish("What happened")
