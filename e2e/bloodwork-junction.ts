// bloodwork's Junction client (apps/bloodwork/src/junction.ts) against Junction's sandbox, in Bun, no Worker: the
// catalog (ApoB at Quest and Labcorp), PSCs near a ZIP and their slots, a pricing estimate, then a user and a walk-in
// order for Quest ApoB, simulated to `requisition_created`, a booked and rescheduled slot, the requisition PDF, a
// simulated critical result, the structured results and the lab's PDF. A second order is booked, then its appointment
// and the order cancelled.
//
//   bun e2e/bloodwork-junction.ts     needs JUNCTION_API_KEY (the repo root's .env: the sandbox key)
//
// Artifacts (every answer as JSON, the PDFs, summary.md) in .e2e/<timestamp>/bloodwork-junction/.
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import {
  type Appointment,
  Junction,
  JUNCTION_API_URL,
  JunctionConfig,
  LABS,
  type Order
} from "../apps/bloodwork/src/junction.ts"
import { artifacts } from "./bloodwork-artifacts.ts"
import { check, section } from "./harness.ts"
import { clearSandboxUsers } from "./junctionSandbox.ts"

/** Each consent, given now. */
const consentsNow = () => {
  const at = new Date().toISOString()

  return { "hipaa-authorization": at, "terms-of-use": at, "telehealth-informed-consent": at }
}

const { facts, save, finish } = await artifacts("bloodwork-junction")

if (!process.env.JUNCTION_API_KEY) {
  console.error("JUNCTION_API_KEY is not set (the repo root's .env).")
  process.exit(1)
}

// A clean sandbox (it holds 50 users; this e2e makes a few).
console.log(`junction sandbox: ${await clearSandboxUsers()} users cleared`)

const layer = Junction.layer.pipe(Layer.provide(Layer.mergeAll(JunctionConfig.layer, FetchHttpClient.layer)))

const run = <A, E>(effect: Effect.Effect<A, E, Junction>) => Effect.runPromise(effect.pipe(Effect.provide(layer)))

const junction = <A, E>(f: (j: Junction["Service"]) => Effect.Effect<A, E>) => run(Effect.flatMap(Junction, f))

/** The value, or a failed check. */
const need = <T>(value: T | null | undefined, message: string): T => {
  if (value === null || value === undefined) throw new Error(message)

  return value
}

const isPdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-"

/** Reads the order until `done` holds (the sandbox's simulation may land after it answers). */
const until = async (orderId: string, done: (order: Order) => boolean, seconds = 60) => {
  for (let waited = 0; ; waited += 2) {
    const order = await junction((j) => j.getOrder(orderId))

    if (done(order)) return order

    if (waited >= seconds) throw new Error(`order ${orderId} still ${order.last_event.status} after ${seconds} s`)
    await Bun.sleep(2000)
  }
}

const usd = (minor: number) => `$${(minor / 100).toFixed(2)}`

const stamp = Date.now()

const PATIENT = {
  firstName: "Test",
  lastName: "Patient",
  dob: "1990-01-01",
  gender: "female",
  phone: "+15125550123",
  email: "patient@example.com"
} as const

const ADDRESS = { firstLine: "100 Congress Ave", city: "Austin", state: "TX", zip: "78701" } as const

const ZIP = "78701"

// ── catalog, PSCs, pricing ────────────────────────────────────────────────────

section("bloodwork-junction")

let questApoB = ""

let bookingKeys: Array<string> = []

await check("catalog: ApoB is Quest 5224 and Labcorp 167015", async (c) => {
  const page = await junction((j) =>
    j.searchMarkers({ name: "Apolipoprotein B", labs: ["quest", "labcorp"], aLaCarte: true })
  )

  await save("markers-apob.json", page)
  const apob = page.markers.filter((m) => m.name === "Apolipoprotein B")

  const quest = need(
    apob.find((m) => m.lab_id === LABS.quest),
    "no Quest ApoB"
  )

  const labcorp = need(
    apob.find((m) => m.lab_id === LABS.labcorp),
    "no Labcorp ApoB"
  )

  c.expect(quest.provider_id === "5224", `Quest ApoB: ${quest.provider_id}`)
  c.expect(labcorp.provider_id === "167015", `Labcorp ApoB: ${labcorp.provider_id}`)
  c.expect(
    quest.expected_results?.some((r) => r.loinc?.code === "1884-6"),
    "Quest ApoB doesn't report LOINC 1884-6"
  )
  questApoB = "5224"
  const tests = await junction((j) => j.labTests)
  await save("lab-tests.json", tests)
  c.note(`${page.total} markers match; the team has ${tests.data.length} lab tests`)
})

await check(`PSCs near ${ZIP}: area info and Quest slots`, async (c) => {
  const area = await junction((j) => j.areaInfo(ZIP, 10, ["quest", "labcorp"]))
  await save("area-info.json", area)
  const quest = need(area.central_labs.quest?.patient_service_centers, "no Quest in the area info")
  c.expect(quest.within_radius > 0, "no Quest PSCs within 10 miles")
  c.expect(quest.capabilities.includes("appointment_scheduling_via_junction"), "Junction can't book Quest here")
  const availability = await junction((j) => j.pscAvailability("quest", ZIP, 10))
  await save("psc-availability-quest.json", availability)
  const sites = new Set(availability.slots.map((day) => day.location.code))
  bookingKeys = availability.slots.flatMap((day) => day.slots.map((slot) => slot.booking_key))
  c.expect(bookingKeys.length >= 3, `only ${bookingKeys.length} slots`)
  const first = availability.slots[0]!
  facts.push(
    `PSCs near ${ZIP}: Quest ${quest.within_radius}, Labcorp ${area.central_labs.labcorp?.patient_service_centers.within_radius ?? 0} within 10 mi; ${sites.size} Quest sites with ${bookingKeys.length} slots, first ${first.location.code} ${first.location.address.first_line}, ${first.location.distance} mi, ${first.location.iana_timezone}`
  )
  c.note(`${sites.size} sites, ${bookingKeys.length} slots`)
})

await check("pricing estimate: Quest ApoB in TX", async (c) => {
  const estimate = await junction((j) => j.estimatePricing([questApoB], "TX"))
  await save("pricing-estimate.json", estimate)
  const set = estimate.data[0]!
  const component = (id: string) => set.components.find((x) => x.id === id)?.pricing.base_amount_minor
  const total = set.aggregate_pricing.base_amount_minor ?? 0
  const parts = ["requisition_charge", "lab_charge", "draw_charge"].map(component)
  c.expect(
    parts.every((p) => p !== undefined),
    `components: ${set.components.map((x) => x.id).join(", ")}`
  )
  c.expect(total > 0, `total ${total}`)
  const delta = set.aggregate_pricing.modifiers?.find((m) => m.keys.includes("critical_care"))?.delta_amount_minor
  const critical = typeof delta === "number" ? delta : delta?.maximum
  facts.push(
    `Estimate (sandbox): requisition ${usd(parts[0]!)} + lab ${usd(parts[1]!)} + draw ${usd(parts[2]!)} = ${usd(total)}, plus ${usd(critical ?? 0)} on a critical result`
  )
  c.note(`${usd(total)} (+${usd(critical ?? 0)} critical)`)
})

// ── an order, end to end ──────────────────────────────────────────────────────

let userId = ""

let orderId = ""

let appointment: Appointment | undefined

await check("user: created, and the same user for a repeated client id", async (c) => {
  const clientUserId = `e2e-${stamp}`
  userId = await junction((j) => j.createUser(clientUserId))
  const again = await junction((j) => j.createUser(clientUserId))
  c.expect(again === userId, `repeat answered ${again}, first ${userId}`)
  await save("user.json", { clientUserId, userId })
})

await check("order: walk-in Quest ApoB, idempotent, fasting", async (c) => {
  const request = {
    userId,
    providerIds: [questApoB],
    patient: PATIENT,
    address: ADDRESS,
    consents: consentsNow(),
    idempotencyKey: `e2e-order-${stamp}`
  }

  const order = await junction((j) => j.createOrder(request))
  await save("order-created.json", order)
  const repeat = await junction((j) => j.createOrder(request))
  c.expect(repeat.id === order.id, `repeat made ${repeat.id}, first ${order.id}`)
  c.expect(order.last_event.status === "received.walk_in_test.ordered", order.last_event.status)
  c.expect(order.lab_test.auto_generated && order.lab_test.lab?.slug === "quest", "not an auto-generated Quest test")
  c.expect(order.lab_test.fasting, "ApoB should be fasting")
  orderId = order.id
  facts.push(
    `Order ${order.id}: auto-generated lab test, fasting ${order.lab_test.fasting}, physician ${order.physician?.first_name} ${order.physician?.last_name}`
  )
})

await check("booking before the requisition is refused", async (c) => {
  const refused = await junction((j) => j.bookAppointment(orderId, bookingKeys[0]!).pipe(Effect.flip))
  c.expect(refused.status >= 400 && refused.status < 500, `status ${refused.status}`)
  c.note(`${refused.status}: ${refused.message}`)
})

await check("simulate to requisition_created", async () => {
  await junction((j) => j.simulate(orderId, "received.walk_in_test.requisition_created"))
  const order = await until(orderId, (o) => o.last_event.status === "received.walk_in_test.requisition_created")
  await save("order-requisition-created.json", order)
})

await check("book, reschedule and read the appointment", async (c) => {
  const booked = await junction((j) => j.bookAppointment(orderId, bookingKeys[0]!))
  await save("appointment-booked.json", booked)
  c.expect(booked.event_status === "scheduled", `event_status ${booked.event_status}`)
  c.expect(booked.external_id, "no external_id")
  const moved = await junction((j) => j.rescheduleAppointment(orderId, bookingKeys[2]!))
  await save("appointment-rescheduled.json", moved)
  c.expect(moved.id === booked.id && moved.start_at !== booked.start_at, "reschedule didn't move the same appointment")
  appointment = await junction((j) => j.getAppointment(orderId))
  c.expect(appointment.start_at === moved.start_at, "get_appointment disagrees")
  const order = await junction((j) => j.getOrder(orderId))
  c.expect(order.details.data?.appointment_id === booked.id, "order doesn't name the appointment")
  facts.push(
    `Appointment ${booked.id} (code ${booked.external_id}) at ${booked.location_name}, ${booked.address.first_line}: ${booked.start_at} → rescheduled ${moved.start_at}; order now ${order.last_event.status}`
  )
})

await check("requisition PDF", async (c) => {
  const pdf = await junction((j) => j.requisitionPdf(orderId))
  c.expect(isPdf(pdf), "not a PDF")
  await save("requisition.pdf", pdf)
  c.note(`${pdf.length} bytes`)
})

await check("simulate to completed with a critical result", async () => {
  await junction((j) =>
    j.simulate(orderId, "completed.walk_in_test.completed", { interpretation: "critical", result_types: ["numeric"] })
  )
  const order = await until(orderId, (o) => o.last_event.status === "completed.walk_in_test.completed")
  await save("order-completed.json", order)
  facts.push(`Lifecycle: ${order.events.map((e) => e.status).join(" → ")}; interpretation ${order.interpretation}`)
})

await check("structured results and the lab's PDF", async (c) => {
  const report = await junction((j) => j.results(orderId))
  await save("results.json", report)
  c.expect(report.metadata.status === "final", `status ${report.metadata.status}`)
  c.expect(report.metadata.interpretation === "critical", `interpretation ${report.metadata.interpretation}`)

  const apob = need(
    report.results.find((r) => r.loinc === "1884-6"),
    "no ApoB result"
  )

  c.expect(apob.value !== null, "ApoB's result isn't numeric")
  const pdf = await junction((j) => j.resultPdf(orderId))
  c.expect(isPdf(pdf), "result isn't a PDF")
  await save("result.pdf", pdf)
  facts.push(
    `Result: ${apob.name} ${apob.value} ${apob.unit} (range ${apob.min_range_value}–${apob.max_range_value}), ${apob.interpretation}; PDF ${pdf.length} bytes`
  )
})

// ── cancelling ────────────────────────────────────────────────────────────────

await check("cancel: appointment, then the order", async (c) => {
  const order = await junction((j) =>
    j.createOrder({
      userId,
      providerIds: [questApoB],
      patient: PATIENT,
      address: ADDRESS,
      consents: consentsNow(),
      idempotencyKey: `e2e-cancel-${stamp}`
    })
  )

  await junction((j) => j.simulate(order.id, "received.walk_in_test.requisition_created"))
  await until(order.id, (o) => o.last_event.status === "received.walk_in_test.requisition_created")
  await junction((j) => j.bookAppointment(order.id, bookingKeys[1]!))
  const reasons = await junction((j) => j.cancellationReasons)
  await save("cancellation-reasons.json", reasons)
  c.expect(reasons.length > 0, "no cancellation reasons")
  const cancelled = await junction((j) => j.cancelAppointment(order.id, reasons[0]!.id, "e2e"))
  await save("appointment-cancelled.json", cancelled)
  c.expect(cancelled.event_status === "cancelled", `appointment ${cancelled.event_status}`)
  const gone = await junction((j) => j.cancelOrder(order.id))
  await save("order-cancelled.json", gone)
  c.expect(gone.last_event.status === "cancelled.walk_in_test.cancelled", `order ${gone.last_event.status}`)
  facts.push(`Cancel: order ${order.id}'s appointment, then the order → ${gone.last_event.status}`)
})

await finish("What the sandbox answered", [`Junction: ${JUNCTION_API_URL}`, ""])
