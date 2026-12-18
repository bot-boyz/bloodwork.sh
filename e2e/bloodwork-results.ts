// bloodwork's results, MCP events and retention (apps/bloodwork/src/{webhooks,results,events,retention}.ts) under
// `alchemy dev`, against Junction's sandbox:
//
// Two patients, each quoted over MCP, given a time on the quote's page (the slot picked on /q/<id>), consented there
// (one shares results with their agent, one doesn't), paid on the wallet rail (the dev seam, `devPay`), then moved
// along in Junction's sandbox by the dev seam, whose webhooks reach /webhooks/junction signed like Svix's.
//
// 1. A simulated final result emails the patient their link to the lab's report (dev mail capture; the link serves the
//    PDF), and get_results answers structured results and a working PDF link only for the patient who opted in; the
//    other is refused.
// 2. events/poll returns appointment.booked after the time picked on the page is booked, and results.ready only with
//    the opt-in (the other is Forbidden).
// 3. A simulated critical result sends results.critical (markers and flag, no value) to the opted-in agent, by
//    events/poll and by an events/subscribe webhook to a local receiver on :8713 that checks the Standard Webhooks
//    signature and answers the verification challenge; the other agent can neither poll nor subscribe to it, and the
//    receiver gets nothing for that quote.
// 4. Retention: the cron at 89 days after the final result keeps the contact details; at 91 days it deletes them from
//    the quote, its events and the order, and keeps Junction's ids and the order and payment rows (read from the
//    local D1). 5b: a quote never ordered goes 30 days after it expires. 5c: 7 years after the order's last change,
//    the order goes with its quote, events (the critical-result flag), subscriptions, deliveries and incidents. The
//    far-future runs expire every dev order and quote, so other suites' data goes with them.
// 6. Tracking (apps/bloodwork/src/tracking.ts), on the quote whose patient doesn't share results: get_order projects
//    the result dates from the booked appointment; a simulated partial result makes the order drawn, with Junction's
//    own two dates, `sample.collected` and `results.partial`, and one sample-received email; the dev seam moves the
//    dates two days (`results.eta_changed` by poll and webhook, and the delay email); the cron past the worst-case date
//    sends `results.late` and raises `results_overdue` once. A signed `labtest.order_tracking.updated` through its dev
//    seam revises the date (basis `lab`, its reason in `updates`, the test's own date) with one `results.eta_changed`;
//    an older snapshot after it changes nothing. get_results' pending refusal carries get_order's date, and
//    search_tests the median and 7-day turnaround.
// Also: Junction's webhook refuses a bad signature and applies a repeated svix-id once; events/list and server/discover
// declare the extension.
//
//   bun e2e/bloodwork-results.ts     starts `alchemy dev` (stage dev-bloodwork, :8710) unless it's up; needs the root
//                                     .env's Junction sandbox key and the internet
//
// Artifacts (MCP transcript, polls, webhook deliveries, emails, PDFs, D1 rows, summary.md) in
// .e2e/<timestamp>/bloodwork-results/.

import { Effect } from "effect"
import { DEV_JUNCTION_WEBHOOK_SECRET, signedHeaders, verify } from "../apps/bloodwork/src/standardWebhooks.ts"
import {
  artifacts,
  capturedEmails,
  d1,
  devPay,
  isPdf,
  mcpClient,
  shapesChecked,
  startStack
} from "./bloodwork-artifacts.ts"
import { check, type Json, section } from "./harness.ts"

const BASE = "http://localhost:8710"

const RECEIVER_PORT = 8713

const DAY = 86_400_000

const { facts, save, finish } = await artifacts("bloodwork-results")

const { transcript, rpc, answer, email, until, orderStatus, shapes } = mcpClient({
  clientCapabilities: { extensions: { "io.modelcontextprotocol/events": {} } },
  mailMs: 30_000,
  untilMs: 90_000
})

// ── MCP ───────────────────────────────────────────────────────────────────────

/** An events/* request naming `name` (in Mcp-Name, as the extension requires). */
const events = (method: string, name: string, params: Record<string, unknown>) => rpc(method, { name, ...params }, name)

const poll = (name: string, quoteId: string, cursor: string | null) =>
  events("events/poll", name, { arguments: { quote_id: quoteId }, cursor })

// ── the webhook receiver ──────────────────────────────────────────────────────

const secret = `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))}`

type Delivery = { path: string; headers: Record<string, string>; body: Json; verified: boolean }

const received: Array<Delivery> = []

const receiver = Bun.serve({
  port: RECEIVER_PORT,
  async fetch(request) {
    const raw = await request.text()
    const verified = await Effect.runPromise(verify(secret, "webhook", request.headers, raw))
    const body = JSON.parse(raw)

    received.push({
      path: new URL(request.url).pathname,
      headers: Object.fromEntries(
        [...request.headers].filter(([key]) => key.startsWith("webhook-") || key === "x-mcp-subscription-id")
      ),
      body,
      verified
    })

    if (!verified) return new Response("bad signature", { status: 401 })

    if (body.type === "verification") return Response.json({ challenge: body.challenge })

    return new Response(null, { status: 204 })
  }
})

const HOOK = `http://localhost:${RECEIVER_PORT}/hooks/bloodwork`

/** The tracking events' subscriber, apart from the results events' (which must hear nothing of the unshared quote). */
const TRACKING_HOOK = `http://localhost:${RECEIVER_PORT}/hooks/tracking`

const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10)

/** Junction's own order, read from the sandbox with dev's key. */
const junctionOrder = async (quoteId: string) => {
  const [row] = await d1<{ junction_order_id: string }>(
    "SELECT junction_order_id FROM orders WHERE quote_id = ?",
    quoteId
  )

  const response = await fetch(`https://api.sandbox.us.junction.com/v3/order/${row!.junction_order_id}`, {
    headers: { "x-vital-api-key": process.env.JUNCTION_API_KEY! }
  })

  return (await response.json()) as Json
}

const cron = async (time: number) => {
  const response = await fetch(`${BASE}/cdn-cgi/handler/scheduled?time=${time}`)

  if (!response.ok) throw new Error(`scheduled: ${response.status} ${await response.text()}`)
}

// ── a quote booked on its page and paid ───────────────────────────────────────

let patients = 0

/**
 * A quote for ApoB in Austin, its time picked on the quote's page from the times it lists, consented there (sharing
 * results or not). The time is at the first center that lists times, a few hours out (the earliest can pass while this
 * runs).
 */
const pickedOnPage = async (shareResults: boolean) => {
  patients += 1

  const quoted = await answer("quote", {
    patient: {
      first_name: shareResults ? "Ada" : "Grace",
      last_name: "Results",
      dob: "1985-12-10",
      sex: "female",
      email: `results.${Date.now()}.${patients}@example.com`,
      phone: "+15125550123",
      address: { line1: "500 W 2nd St", city: "Austin", state: "TX", zip: "78701" }
    },
    tests: [{ quest: "5224", labcorp: "167015" }],
    radius_miles: 10
  })

  const quoteId = quoted.quote_id as string
  const mail = await email(`/q/${quoteId}?t=`)
  const link = mail.text.match(/http:\/\/localhost:8710\/q\/q_[0-9a-f]{32}\?t=[\w.-]+/)![0]
  const token = new URL(link).searchParams.get("t")!
  await fetch(link)

  const { sites } = (await (await fetch(`${BASE}/q/${quoteId}/sites`)).json()) as {
    sites: Array<{ site_code: string; times: Array<{ booking_key: string }> }>
  }

  const site = sites.find((s) => s.times.length > 0)

  if (!site) throw new Error("the quote's page lists no times")
  const bookingKey = site.times[Math.min(3, site.times.length - 1)]!.booking_key

  const picked = await fetch(`${BASE}/q/${quoteId}/slot`, {
    method: "POST",
    body: new URLSearchParams({ t: token, site_code: site.site_code, booking_key: bookingKey })
  })

  if (picked.status !== 200) throw new Error(`picking the time answered ${picked.status}`)

  const consented = await fetch(`${BASE}/q/${quoteId}/consent`, {
    method: "POST",
    body: new URLSearchParams({
      t: token,
      "hipaa-authorization": "on",
      "telehealth-informed-consent": "on",
      "terms-of-use": "on",
      ...(shareResults ? { results: "on" } : {})
    }),
    redirect: "manual"
  })

  if (consented.status !== 200) throw new Error(`consent answered ${consented.status}`)

  return answer("get_order", { quote_id: quoteId })
}

const simulate = async (quoteId: string, query: string) => {
  const response = await fetch(`${BASE}/dev/orders/${quoteId}/simulate?${query}`, { method: "POST" })
  const body = await response.json()

  if (!response.ok) throw new Error(`simulate ${quoteId} ${query}: ${response.status} ${JSON.stringify(body)}`)

  return body
}

/** Polls `name` from `cursor` until it returns an event. */
const pollFor = (name: string, quoteId: string, cursor: string) =>
  until(`${name} for ${quoteId}`, async () => {
    const message = await poll(name, quoteId, cursor)

    return message.result?.events?.length > 0 ? message.result : undefined
  })

// ── the run ───────────────────────────────────────────────────────────────────

const stop = await startStack()

try {
  section("bloodwork-results")

  await check("server/discover declares the Events extension; events/list lists the 12 event types", async (c) => {
    const discover = await rpc("server/discover", {})
    const extensions = discover.result?.capabilities?.extensions ?? {}
    c.expect("io.modelcontextprotocol/events" in extensions, `capabilities ${JSON.stringify(discover).slice(0, 300)}`)
    const listed = await rpc("events/list", {})
    await save("events-list.json", listed)
    const names = (listed.result?.events ?? []).map((e: Json) => e.name)

    c.expect(
      [
        "quote.updated",
        "consent.given",
        "order.placed",
        "appointment.booked",
        "appointment.changed",
        "order.cancelled",
        "results.ready",
        "results.critical",
        "sample.collected",
        "results.eta_changed",
        "results.partial",
        "results.late"
      ].every((n) => names.includes(n)) && listed.result.resultType === "complete",
      `events ${names.join(", ")}`
    )

    c.expect(
      listed.result.events.every((e: Json) => e.delivery.includes("poll") && e.delivery.includes("webhook")),
      "delivery modes"
    )

    const mismatch = await rpc("events/poll", { name: "results.ready", arguments: {} }, "quote.updated")
    c.expect(mismatch.error?.code === -32020, `a mismatched Mcp-Name answered ${JSON.stringify(mismatch)}`)
  })

  await check("Junction's webhook refuses a bad signature and applies a repeated svix-id once", async (c) => {
    const body = JSON.stringify({ event_type: "labtest.order.updated", client_user_id: "q_unknown", data: {} })

    const forged = await Effect.runPromise(
      signedHeaders("whsec_Zm9yZ2VkLXNlY3JldC1mb3JnZWQtc2VjcmV0", "svix", "msg_e2e_forged", body)
    )

    const refused = await fetch(`${BASE}/webhooks/junction`, { method: "POST", headers: forged, body })
    c.expect(refused.status === 400, `a forged webhook answered ${refused.status}`)

    const headers = await Effect.runPromise(
      signedHeaders(DEV_JUNCTION_WEBHOOK_SECRET, "svix", `msg_e2e_${Date.now()}`, body)
    )

    const first = await (await fetch(`${BASE}/webhooks/junction`, { method: "POST", headers, body })).json()
    const again = await (await fetch(`${BASE}/webhooks/junction`, { method: "POST", headers, body })).json()
    c.expect(first.outcome === "no such order" && again.outcome === "duplicate", `${first.outcome}, ${again.outcome}`)
  })

  let shared: Json = {}
  let unshared: Json = {}
  const cursors: Record<string, string> = {}

  // The agent starts its polls (a null cursor is "from now") and subscribes its webhook before the order.
  await check(
    "2. events/poll returns appointment.booked once the time picked on the quote's page is booked",
    async (c) => {
      shared = await pickedOnPage(true)
      unshared = await pickedOnPage(false)
      c.expect(shared.slot && shared.consent.results_opt_in === true, `shared ${JSON.stringify(shared.consent)}`)
      c.expect(unshared.consent.results_opt_in === false, `unshared ${JSON.stringify(unshared.consent)}`)

      for (const q of [shared, unshared]) {
        const started = await poll("appointment.booked", q.quote_id, null)
        c.expect(started.result?.events?.length === 0 && started.result.cursor, JSON.stringify(started))
        cursors[`${q.quote_id}:booked`] = started.result.cursor
      }

      cursors.sharedResults = (await poll("results.ready", shared.quote_id, null)).result.cursor
      cursors.sharedCritical = (await poll("results.critical", shared.quote_id, null)).result.cursor

      for (const name of ["results.critical", "appointment.booked"]) {
        const subscribed = await events("events/subscribe", name, {
          arguments: { quote_id: shared.quote_id },
          delivery: { mode: "webhook", url: HOOK, secret },
          ttlMs: 3_600_000
        })

        await save(`subscribe-${name}.json`, subscribed)
        c.expect(
          subscribed.result?.id?.startsWith("sub_") && subscribed.result.refreshBefore,
          JSON.stringify(subscribed)
        )
      }

      const challenges = received.filter((d) => d.body.type === "verification")
      c.expect(challenges.length === 1 && challenges[0]!.verified, `${challenges.length} verification challenges`)

      for (const q of [shared, unshared]) {
        await devPay(q.quote_id, "mpp")
        await orderStatus(q.quote_id, "ordered")
        const moved = await simulate(q.quote_id, "status=requisition_created")
        await save(`simulate-requisition-${q === shared ? "shared" : "unshared"}.json`, moved)
        await orderStatus(q.quote_id, "booked")
      }

      const booked = await pollFor("appointment.booked", shared.quote_id, cursors[`${shared.quote_id}:booked`]!)
      await save("poll-appointment-booked.json", booked)
      const event = booked.events[0]
      c.expect(event.name === "appointment.booked" && event.data.quote_id === shared.quote_id, JSON.stringify(event))
      c.expect(event.data.appointment.site_code === shared.slot.site_code, "booked at another center than picked")

      const delivered = await until("appointment.booked by webhook", async () =>
        received.find((d) => d.body.name === "appointment.booked" && d.body.data?.quote_id === shared.quote_id)
      )

      c.expect(delivered.verified && delivered.headers["x-mcp-subscription-id"], JSON.stringify(delivered.headers))
      cursors.sharedAfterBooked = booked.cursor

      facts.push(
        `Quote ${shared.quote_id} (shares results): time picked on its page at ${shared.slot.site_name} ${shared.slot.local}; paid; booked ${event.data.appointment.start} (polled and delivered by webhook ${delivered.headers["webhook-id"]})`,
        `Quote ${unshared.quote_id} (doesn't share): paid and booked the same way`
      )
    }
  )

  // On the patient who keeps results from the agent: tracking isn't gated on results sharing. The sandbox's first
  // lab-side status is a partial result, which is the draw. The late check runs past Junction's own worst-case date:
  // the recheck reads Junction's order, not the moved dates.
  await check(
    "6. tracking: projected dates when booked, Junction's after the draw, and events for the draw, partial results, a moved date and a late result",
    async (c) => {
      const id = unshared.quote_id as string
      const names = ["sample.collected", "results.partial", "results.eta_changed", "results.late"]
      const from: Record<string, string> = {}

      for (const name of names) from[name] = (await poll(name, id, null)).result.cursor

      const subscribed = await events("events/subscribe", "results.eta_changed", {
        arguments: { quote_id: id },
        delivery: { mode: "webhook", url: TRACKING_HOOK, secret },
        ttlMs: 3_600_000
      })

      c.expect(subscribed.result?.id?.startsWith("sub_"), JSON.stringify(subscribed))

      const booked = await answer("get_order", { quote_id: id })
      await save("tracking-booked.json", booked.order.tracking)
      const projected = booked.order.tracking
      const typical = projected.results.turnaround_days.typical as number
      const drawDay = (booked.order.appointment.start_local as string).slice(0, 10)

      c.expect(
        projected.results.status === "projected" && projected.results.expected_on === addDays(drawDay, typical),
        `booked: ${JSON.stringify(projected.results)} for a draw on ${drawDay}`
      )

      c.expect(
        projected.steps.map((step: Json) => `${step.key}:${step.state}`).join() ===
          "ordered:done,booked:done,drawn:current,results:upcoming" &&
          projected.steps[0].at &&
          projected.steps[1].at,
        `steps ${JSON.stringify(projected.steps)}`
      )

      const sharedOrder = await answer("get_order", { quote_id: shared.quote_id })

      const pending = await rpc(
        "tools/call",
        { name: "get_results", arguments: { quote_id: shared.quote_id } },
        "get_results"
      )

      const refusal = pending.result?.structuredContent?.error
      await save("get-results-pending.json", pending)

      c.expect(
        refusal?.code === "results_pending" &&
          refusal.details.expected_on === sharedOrder.order.tracking.results.expected_on,
        `pending: ${JSON.stringify(refusal)}`
      )

      const found = await answer("search_tests", { tests: ["5224"], state: "TX" })
      const turnaround = found.results[0].matches[0].labs.quest[0].turnaround_days
      await save("search-turnaround.json", turnaround)

      c.expect(
        typeof turnaround.median === "number" && typeof turnaround.recent.typical === "number",
        `turnaround ${JSON.stringify(turnaround)}`
      )

      await save("simulate-partial.json", await simulate(id, "status=partial_results"))
      const drawn = await orderStatus(id, "drawn")
      const junction = await junctionOrder(id)
      await save("tracking-drawn.json", { tracking: drawn.order.tracking, junction })
      await until(
        "the sample-received email",
        async () => (await capturedEmails("has your sample.", `${BASE}/q/${id}`))[0]
      )
      const sampleMail = await capturedEmails("has your sample.", `${BASE}/q/${id}`)
      await save("sample-received-email.txt", sampleMail[0])
      c.expect(sampleMail.length === 1, `${sampleMail.length} sample-received emails`)
      const atLab = drawn.order.tracking.results

      c.expect(
        atLab.status === "on_track" &&
          atLab.expected_on === junction.expected_result_by_date &&
          atLab.latest_on === junction.worst_case_result_by_date &&
          atLab.expected_on,
        `drawn: ${JSON.stringify(atLab)} against Junction's ${junction.expected_result_by_date}, ${junction.worst_case_result_by_date}`
      )

      const collected = await pollFor("sample.collected", id, from["sample.collected"]!)
      await save("poll-sample-collected.json", collected)

      c.expect(
        collected.events.length === 1 &&
          collected.events[0].data.collected_at &&
          collected.events[0].data.tracking.results.expected_on === atLab.expected_on,
        JSON.stringify(collected.events)
      )

      const partial = await pollFor("results.partial", id, from["results.partial"]!)
      await save("poll-results-partial.json", partial)
      const tests = partial.events[0].data.tracking.tests as Array<Json>

      c.expect(
        tests.some((t) => t.status === "resulted") && tests.every((t) => Object.keys(t).join() === "name,status"),
        `tests ${JSON.stringify(tests)}`
      )

      const started = Date.now()
      const later = { expected_on: addDays(atLab.expected_on, 2), latest_on: addDays(atLab.latest_on, 2) }

      const seam = await fetch(`${BASE}/dev/orders/${id}/eta?${new URLSearchParams(later)}`, { method: "POST" })
      c.expect(seam.ok, `the eta seam answered ${seam.status}`)
      const changed = await pollFor("results.eta_changed", id, from["results.eta_changed"]!)
      await save("poll-results-eta-changed.json", changed)
      const eta = changed.events[0].data

      c.expect(
        changed.events.length === 1 &&
          eta.previous.expected_on === atLab.expected_on &&
          eta.tracking.results.expected_on === later.expected_on &&
          eta.tracking.results.status === "revised" &&
          eta.tracking.updates.length === 1,
        JSON.stringify(eta)
      )

      const hooked = await until("results.eta_changed by webhook", async () =>
        received.find((d) => d.path === "/hooks/tracking" && d.body.name === "results.eta_changed")
      )

      c.expect(hooked.verified && hooked.body.data.quote_id === id, "the eta delivery")
      const mail = await email("now expects your results")
      await save("delay-email.txt", mail.text)
      c.expect(mail.mtime >= started, "the delay email isn't this run's")

      const pastLatest = Date.parse(junction.worst_case_result_by_date) + 2 * DAY
      await cron(pastLatest)
      const late = await pollFor("results.late", id, from["results.late"]!)
      await save("poll-results-late.json", late)
      await cron(pastLatest + 3_600_000)
      const again = await poll("results.late", id, from["results.late"]!)

      const incidents = await d1<{ detail: string }>(
        "SELECT detail FROM incidents WHERE quote_id = ? AND kind = 'results_overdue'",
        id
      )

      c.expect(
        late.events[0].data.days_late >= 1 && late.events[0].data.tracking.results.status === "late",
        JSON.stringify(late.events[0].data)
      )

      c.expect(
        again.result.events.length === 1 && incidents.length === 1,
        `${again.result.events.length} late events, ${incidents.length} incidents`
      )

      const lateMail = await email("hasn't sent your results")
      c.expect(lateMail.mtime >= started, "the late email isn't this run's")

      const revisedOn = addDays(atLab.expected_on, 4)
      const reason = "The lab needs additional processing time."
      const marker = (await answer("get_order", { quote_id: id })).order.tracking.tests[0].name as string

      const snapshot = (createdAt: string, on: string) => ({
        expected_at: {
          final_results: { original_estimate: `${atLab.expected_on}T17:00:00Z`, current_estimate: `${on}T17:00:00Z` }
        },
        collected_at: null,
        markers: [
          {
            id: -1,
            name: marker,
            status: "pending",
            expected_at: { original_estimate: null, current_estimate: `${on}T17:00:00Z` }
          }
        ],
        updates: [
          { created_at: createdAt, reason, revised_estimate: `${on}T17:00:00Z`, source: "lab", impacted_markers: [] }
        ]
      })

      const tracked = async (body: object) =>
        (await fetch(`${BASE}/dev/orders/${id}/tracking`, { method: "POST", body: JSON.stringify(body) })).json()

      const newer = new Date().toISOString()
      const delivered = await tracked(snapshot(newer, revisedOn))
      await save("tracking-delivery.json", delivered)

      const revision = await until("results.eta_changed from order tracking", async () => {
        const polled = await poll("results.eta_changed", id, from["results.eta_changed"]!)

        return polled.result.events.find((e: Json) => e.data.source === "lab")
      })

      await save("poll-results-eta-changed-tracking.json", revision)
      const revised = (await answer("get_order", { quote_id: id })).order.tracking
      await save("tracking-revised.json", revised)

      c.expect(
        revision.data.reason === reason &&
          revision.data.tracking.results.expected_on === revisedOn &&
          revised.results.status === "revised" &&
          revised.results.basis === "lab" &&
          revised.updates.at(-1).reason === reason &&
          revised.updates.at(-1).source === "lab" &&
          revised.tests[0].expected_on === revisedOn,
        `revised: ${JSON.stringify(revised)}`
      )

      const stale = await tracked(snapshot(new Date(Date.parse(newer) - DAY).toISOString(), addDays(revisedOn, 3)))
      const afterStale = (await answer("get_order", { quote_id: id })).order.tracking

      const revisions = (await poll("results.eta_changed", id, from["results.eta_changed"]!)).result.events.filter(
        (e: Json) => e.data.source === "lab"
      )

      c.expect(
        JSON.parse(stale.answer).outcome === "older snapshot" &&
          afterStale.results.expected_on === revisedOn &&
          revisions.length === 1,
        `stale: ${stale.answer}, ${revisions.length} lab revisions, expected_on ${afterStale.results.expected_on}`
      )

      facts.push(
        `Tracking for ${id} (results not shared): projected ${projected.results.expected_on} from a draw on ${drawDay} + ${typical} days; drawn with Junction's ${atLab.expected_on} / ${atLab.latest_on}; sample.collected and results.partial (${tests.map((t) => `${t.name} ${t.status}`).join(", ")}); results.eta_changed to ${later.expected_on} by poll and webhook ${hooked.headers["webhook-id"]}, with the delay email; results.late (${late.events[0].data.days_late} days) and one results_overdue incident after two cron runs`,
        `Order tracking for ${id}: a signed labtest.order_tracking.updated moved expected_on to ${revisedOn} (basis lab, "${reason}", ${marker} expected ${revised.tests[0].expected_on}) with one results.eta_changed; an older snapshot after it answered ${JSON.parse(stale.answer).outcome}`,
        `get_results pending for ${shared.quote_id}: expected_on ${refusal?.details.expected_on}; search_tests turnaround for Quest 5224: ${JSON.stringify(turnaround)}`
      )
    }
  )

  await check(
    "3. a critical result sends results.critical (markers and flag only) by poll and webhook to the opted-in agent, nothing to the other",
    async (c) => {
      for (const q of [shared, unshared]) {
        const moved = await simulate(q.quote_id, "status=completed&interpretation=critical")
        await save(`simulate-completed-${q === shared ? "shared" : "unshared"}.json`, moved)
      }

      const polled = await pollFor("results.critical", shared.quote_id, cursors.sharedCritical!)
      await save("poll-results-critical.json", polled)
      const event = polled.events[0]
      const markers = event.data.markers as Array<Json>
      c.expect(markers.length > 0, "no markers")

      c.expect(
        markers.every(
          (m) =>
            m.interpretation === "critical" &&
            typeof m.name === "string" &&
            Object.keys(m).every((k) => ["name", "loinc", "interpretation"].includes(k))
        ),
        `markers carry more than name and flag: ${JSON.stringify(markers)}`
      )

      const hooked = await until("results.critical by webhook", async () =>
        received.find((d) => d.body.name === "results.critical")
      )

      await save("webhook-results-critical.json", hooked)
      c.expect(hooked.verified, "the delivery's signature didn't verify")
      c.expect(hooked.body.data.quote_id === shared.quote_id, `delivered for ${hooked.body.data.quote_id}`)
      c.expect(JSON.stringify(hooked.body.data.markers) === JSON.stringify(markers), "webhook and poll differ")
      c.expect(typeof hooked.body.cursor === "string" && hooked.headers["webhook-id"]?.startsWith("msg_"), "cursor/id")

      const refusedPoll = await poll("results.critical", unshared.quote_id, null)

      const refusedSubscribe = await events("events/subscribe", "results.critical", {
        arguments: { quote_id: unshared.quote_id },
        delivery: { url: HOOK, secret }
      })

      await save("unshared-refusals.json", { poll: refusedPoll, subscribe: refusedSubscribe })
      c.expect(refusedPoll.error?.code === -32024, `poll ${JSON.stringify(refusedPoll)}`)
      c.expect(refusedSubscribe.error?.code === -32024, `subscribe ${JSON.stringify(refusedSubscribe)}`)
      c.expect(
        !received.some((d) => d.path === "/hooks/bloodwork" && d.body.data?.quote_id === unshared.quote_id),
        "the receiver got the other quote"
      )

      facts.push(
        `results.critical for ${shared.quote_id}: ${JSON.stringify(markers)} (poll and webhook ${hooked.headers["webhook-id"]}, subscription ${hooked.headers["x-mcp-subscription-id"]})`,
        `${unshared.quote_id}: events/poll and events/subscribe on results.critical answer ${refusedPoll.error?.code} "${refusedPoll.error?.message}"`
      )
    }
  )

  // `next` is there only where the quote waits on a call: reading results the patient shares.
  await check(
    "1. a final result emails the patient their report link; get_results answers only with the opt-in",
    async (c) => {
      for (const q of [shared, unshared]) {
        const view = await orderStatus(q.quote_id, "resulted")
        const next = view.next?.map((n: Json) => n.tool).join() ?? ""
        c.expect(next === (q === shared ? "get_results" : ""), `${q.quote_id} next: ${JSON.stringify(view.next)}`)
        const mail = await email(`/results/${q.quote_id}.pdf?t=`, 60_000)
        const who = q === shared ? "shared" : "unshared"
        await save(`results-email-${who}.txt`, mail.text)
        c.expect(/results are ready|has sent your results/.test(mail.text), "not a results email")
        c.expect(!/\d+(\.\d+)?\s*mg\/dL/.test(mail.text), "the email carries a value")
        const link = mail.text.match(/http:\/\/localhost:8710\/results\/q_[0-9a-f]{32}\.pdf\?t=[\w.-]+/)![0]
        const pdf = await fetch(link)
        const bytes = new Uint8Array(await pdf.arrayBuffer())
        c.expect(pdf.ok && isPdf(bytes), `the emailed link answered ${pdf.status}`)
        await save(`results-emailed-${who}.pdf`, bytes)
      }

      const results = await answer("get_results", { quote_id: shared.quote_id })
      await save("get-results-shared.json", results)
      c.expect(results.report.status === "final" && results.results.length > 0, JSON.stringify(results.report))
      const first = results.results[0]
      c.expect("value" in first && "unit" in first && "range" in first && "loinc" in first, JSON.stringify(first))
      const pdf = await fetch(results.pdf_url)
      const bytes = new Uint8Array(await pdf.arrayBuffer())
      c.expect(pdf.ok && isPdf(bytes), `get_results' pdf_url answered ${pdf.status}`)
      await save("get-results-shared.pdf", bytes)
      const forged = await fetch(results.pdf_url.replace(/t=[^&]+/, "t=1.forged"))
      c.expect(forged.status === 403, `a forged link answered ${forged.status}`)

      const refused = await rpc(
        "tools/call",
        { name: "get_results", arguments: { quote_id: unshared.quote_id } },
        "get_results"
      )

      await save("get-results-unshared.json", refused)
      c.expect(refused.result?.isError === true, `answered ${JSON.stringify(refused).slice(0, 300)}`)
      c.expect(/chose not to share/.test(refused.result.content[0].text), refused.result.content[0].text)
      c.expect(
        refused.result.structuredContent.error.code === "results_not_shared",
        JSON.stringify(refused.result.structuredContent)
      )

      facts.push(
        `get_results ${shared.quote_id}: ${results.results.map((r: Json) => `${r.marker} ${r.result} ${r.unit ?? ""} (${r.interpretation}, LOINC ${r.loinc})`).join("; ")}; PDF ${bytes.length} bytes`,
        `get_results ${unshared.quote_id}: refused, "${refused.result.content[0].text}"`
      )
    }
  )

  // Also replays from the webhook's cursor, which picks up where it left off.
  await check("2. events/poll returns results.ready only with the opt-in", async (c) => {
    const ready = await pollFor("results.ready", shared.quote_id, cursors.sharedResults!)
    await save("poll-results-ready.json", ready)
    c.expect(ready.events[0].name === "results.ready" && ready.events[0].data.report_status === "final", "event")
    const refused = await poll("results.ready", unshared.quote_id, null)
    c.expect(refused.error?.code === -32024, `the other quote answered ${JSON.stringify(refused)}`)

    const replay = await poll("appointment.booked", shared.quote_id, cursors.sharedAfterBooked!)
    c.expect(replay.result?.events?.length === 0, "a cursor replayed an event twice")
    facts.push(`results.ready for ${shared.quote_id} at ${ready.events[0].timestamp}; ${unshared.quote_id} Forbidden`)
  })

  await check(
    "3. the unshared quote's results email links a page that lets the agent read them, then gives the prompt",
    async (c) => {
      const id = unshared.quote_id as string
      const mail = await email(`/results/${id}/share?t=`)
      const link = mail.text.match(new RegExp(`${BASE}/results/${id}/share\\?t=[\\w.-]+`))![0]
      const asked = await fetch(link)
      const page = await asked.text()
      await save("share-page.html", page)
      c.expect(asked.ok && page.includes("Allow my agent to read my results"), `the page answered ${asked.status}`)
      c.expect(page.includes(`/results/${id}.pdf?t=`), "the page doesn't link the PDF")
      const forged = await fetch(link.replace(/t=[^&]+/, "t=1.forged"), { method: "POST" })
      c.expect(forged.status === 403, `a forged link answered ${forged.status}`)
      const before = await rpc("tools/call", { name: "get_results", arguments: { quote_id: id } }, "get_results")
      c.expect(before.result?.isError === true, "get_results answered before the patient allowed it")

      const allowed = await fetch(link, { method: "POST", redirect: "manual" })
      c.expect(allowed.status === 303, `allowing answered ${allowed.status}`)
      const after = await (await fetch(link)).text()
      await save("share-page-allowed.html", after)
      c.expect(after.includes(`order ${id} are ready`), "the page doesn't give the prompt")
      const results = await answer("get_results", { quote_id: id })
      c.expect(results.report.status === "final", JSON.stringify(results.report))

      facts.push(`${id}: the results email's share link allowed the agent; get_results then answered`)
    }
  )

  // order on the paid quote answers its order (as an agent's call after paying would), so this suite has its own order
  // call to count. The stand-in's requests are sent after each response (waitUntil), so the last page view and order's
  // event can land a moment later; earlier checks' fetches send views of their own. The quote page's view goes as the
  // browser that asked (its User-Agent, a real IP), the homepage's only through pa.js in that browser, never from the
  // Worker. One quote is one synthetic visitor (2001:db8::/32): its funnel shares an IP no other quote has.
  await check(
    "5. analytics reach the Pirsch stand-in: the quote page's view (the homepage's are pa.js's), tool calls and one quote's funnel, with nothing personal",
    async (c) => {
      const browser = {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
        "accept-language": "en-US"
      }

      const reordered = await answer("order", { quote_id: shared.quote_id })
      c.expect(reordered.quote_id === shared.quote_id, JSON.stringify(reordered).slice(0, 300))
      c.expect((await fetch(`${BASE}/`, { headers: browser })).ok, "the homepage didn't answer")
      c.expect((await fetch(`${BASE}/q/${shared.quote_id}`, { headers: browser })).ok, "the quote page didn't answer")

      type Sent = { endpoint: string; authorized: boolean; body: Json }

      const pageViews = (sent: Array<Sent>) => sent.filter((r) => r.endpoint === "hit").map((r) => r.body.url)

      const sent = await until("the quote page's view and order's tool call at the stand-in", async () => {
        const all = (await (await fetch(`${BASE}/stand-ins/pirsch/requests`)).json()) as Array<Sent>

        return all.some(
          (r) =>
            r.endpoint === "hit" &&
            r.body.url === "https://bloodwork.sh/q" &&
            r.body.user_agent === browser["user-agent"]
        ) && all.some((r) => r.endpoint === "event" && r.body.event_meta?.tool === "order")
          ? all
          : undefined
      })

      await save("pirsch-requests.json", sent)
      c.expect(
        sent.every((r) => r.authorized && r.body.hostname === "bloodwork.sh"),
        "a request without the key or host"
      )
      const events = sent.filter((r) => r.endpoint === "event").map((r) => r.body)
      const named = (name: string) => events.filter((e) => e.event_name === name)

      c.expect(
        named("tool_called").some((e) => e.event_meta.tool === "quote" && e.event_meta.client === "e2e"),
        "no tool_called for quote by the e2e client"
      )
      c.expect(
        named("tool_called").some((e) => e.event_meta.tool === "order" && e.event_meta.client === "e2e"),
        "no tool_called for order"
      )

      const views = sent.filter((r) => r.endpoint === "hit").map((r) => r.body)
      c.expect(
        views.some(
          (v) =>
            v.url === "https://bloodwork.sh/q" &&
            v.user_agent === browser["user-agent"] &&
            !v.ip.startsWith("2001:db8:")
        ),
        `no /q view as the browser: ${JSON.stringify(views)}`
      )
      c.expect(!pageViews(sent).includes("https://bloodwork.sh/"), "the Worker sent the homepage's view")

      const created = named("quote_created")
      const funnel = ["consent_given", "paid", "results_ready"]

      const visitor = created.find((e) =>
        funnel.every((name) =>
          named(name).some((f) => f.ip === e.ip && (name !== "paid" || f.event_meta.rail === "mpp"))
        )
      )?.ip

      c.expect(typeof visitor === "string" && visitor.startsWith("2001:db8:"), "no quote with its whole funnel")
      c.expect(new Set(created.map((e) => e.ip)).size === created.length, "two quotes share a visitor")

      const text = JSON.stringify(sent)

      for (const secret of [shared.quote_id, unshared.quote_id, "Ada", "Grace", "example.com", "5224", "+1512"]) {
        c.expect(!text.includes(secret), `analytics carry ${secret}`)
      }

      facts.push(
        `Pirsch stand-in: ${pageViews(sent).length} page views, ${events.length} events (${[...new Set(events.map((e) => e.event_name))].join(", ")}); quote funnel visitor ${visitor}`
      )
    }
  )

  await check(
    "4. retention: 91 days after the final result the contact details go; Junction ids, order and payment stay",
    async (c) => {
      const id = shared.quote_id as string

      const [order] = await d1<{ final_result_at: string }>("SELECT final_result_at FROM orders WHERE quote_id = ?", id)

      c.expect(order?.final_result_at, "no final_result_at")
      const finalAt = Date.parse(order!.final_result_at)

      const run = async (days: number) => {
        const response = await fetch(`${BASE}/cdn-cgi/handler/scheduled?time=${finalAt + days * DAY}`)

        if (!response.ok) throw new Error(`scheduled: ${response.status} ${await response.text()}`)
      }

      const quoteRow = () =>
        d1<Json>(
          "SELECT first_name, last_name, dob, email, phone, zip, address, contact_deleted_at FROM quotes WHERE id = ?",
          id
        )

      await run(89)
      const kept = (await quoteRow())[0]
      c.expect(
        kept.email && kept.first_name === "Ada" && !kept.contact_deleted_at,
        `at 89 days: ${JSON.stringify(kept)}`
      )

      await run(91)
      const deleted = (await quoteRow())[0]
      await save("retention-quote.json", { before: kept, after: deleted })

      c.expect(
        deleted.contact_deleted_at &&
          [deleted.first_name, deleted.last_name, deleted.dob, deleted.email, deleted.phone, deleted.zip].every(
            (v) => v === ""
          ) &&
          deleted.address === null,
        `at 91 days: ${JSON.stringify(deleted)}`
      )

      const events = await d1<{ type: string; data: string }>(
        "SELECT type, data FROM quote_events WHERE quote_id = ? ORDER BY seq",
        id
      )

      const leaks = events.filter(
        (e) => e.data.includes(kept.email) || e.data.includes('"patient":{') || e.data.includes(kept.phone)
      )

      c.expect(leaks.length === 0, `events still carry the patient: ${leaks.map((e) => e.type).join(", ")}`)

      const [kept_order] = await d1<Json>(
        "SELECT status, junction_user_id, junction_order_id, payment_rail, payment_id, amount_cents FROM orders WHERE quote_id = ?",
        id
      )

      await save("retention-order.json", kept_order)

      c.expect(
        kept_order?.junction_order_id &&
          kept_order.junction_user_id &&
          kept_order.payment_id &&
          kept_order.amount_cents,
        `the order row lost ${JSON.stringify(kept_order)}`
      )

      const view = await answer("get_order", { quote_id: id })
      c.expect(view.patient.email === "" && view.order.payment.reference === kept_order.payment_id, "get_order")
      facts.push(
        `Retention for ${id} (final result ${order!.final_result_at}): kept at +89 days; at +91 days contact_deleted_at ${deleted.contact_deleted_at}, names/dob/email/phone/zip '' and address NULL, ${events.length} events without the patient; order ${kept_order.status} keeps Junction user ${kept_order.junction_user_id}, order ${kept_order.junction_order_id}, ${kept_order.payment_rail} payment ${kept_order.payment_id} (${kept_order.amount_cents}¢)`
      )
    }
  )

  await check(
    "5b. retention: a quote never ordered is deleted 30 days after it expires, with its events",
    async (c) => {
      const quoted = await answer("quote", {
        patient: {
          first_name: "Never",
          last_name: "Ordered",
          dob: "1985-12-10",
          sex: "female",
          email: `unordered.${Date.now()}@example.com`,
          phone: "+15125550123"
        },
        tests: [{ quest: "5224", labcorp: "167015" }],
        zip: "78701",
        radius_miles: 10
      })

      const id = quoted.quote_id as string
      const [row] = await d1<{ expires_at: string }>("SELECT expires_at FROM quotes WHERE id = ?", id)
      const expires = Date.parse(row!.expires_at)

      const run = async (days: number) => {
        const response = await fetch(`${BASE}/cdn-cgi/handler/scheduled?time=${expires + days * DAY}`)

        if (!response.ok) throw new Error(`scheduled: ${response.status} ${await response.text()}`)
      }

      const rows = async () => ({
        quotes: (await d1("SELECT id FROM quotes WHERE id = ?", id)).length,
        events: (await d1("SELECT seq FROM quote_events WHERE quote_id = ?", id)).length
      })

      await run(29)
      const kept = await rows()
      c.expect(kept.quotes === 1 && kept.events > 0, `at +29 days: ${JSON.stringify(kept)}`)
      await run(31)
      const gone = await rows()
      c.expect(gone.quotes === 0 && gone.events === 0, `at +31 days: ${JSON.stringify(gone)}`)
      facts.push(`Unordered quote ${id}: kept at expiry +29 days, deleted with its events at +31`)
    }
  )

  // `tables` is every table that references a quote (migrations/), by the column it's keyed on; results.critical is the
  // stored critical-result flag. Each cron pass deletes up to 100 orders, and the dev database holds every earlier
  // run's, so it runs until they're gone.
  await check(
    "5c. retention: an order is deleted 7 years after its last change, with its quote and everything keyed to it",
    async (c) => {
      const id = shared.quote_id as string

      const [row] = await d1<{ last: string }>(
        "SELECT max(o.updated_at, q.updated_at) AS last FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.quote_id = ?",
        id
      )

      const last = new Date(row!.last)

      const run = async (at: Date) => {
        const response = await fetch(`${BASE}/cdn-cgi/handler/scheduled?time=${at.getTime()}`)

        if (!response.ok) throw new Error(`scheduled: ${response.status} ${await response.text()}`)
      }

      const sevenYears = (days: number) => {
        const at = new Date(last)
        at.setUTCFullYear(at.getUTCFullYear() + 7)

        return new Date(at.getTime() + days * DAY)
      }

      const tables = [
        ["quotes", "id"],
        ["orders", "quote_id"],
        ["quote_events", "quote_id"],
        ["event_subscriptions", "quote_id"],
        ["event_deliveries", "quote_id"],
        ["incidents", "quote_id"]
      ] as const

      const counts = async () =>
        Object.fromEntries(
          await Promise.all(
            tables.map(async ([table, column]) => [
              table,
              (await d1(`SELECT 1 FROM ${table} WHERE ${column} = ?`, id)).length
            ])
          )
        ) as Record<(typeof tables)[number][0], number>

      await run(sevenYears(-1))
      const kept = await counts()
      c.expect(
        kept.quotes === 1 && kept.orders === 1 && kept.quote_events > 0 && kept.event_subscriptions > 0,
        `at 7 years less a day: ${JSON.stringify(kept)}`
      )
      const critical = await d1("SELECT seq FROM quote_events WHERE quote_id = ? AND type = 'results.critical'", id)
      c.expect(critical.length === 1, `${critical.length} results.critical events before`)

      let gone = kept

      for (let pass = 0; pass < 20 && Object.values(gone).some((n) => n > 0); pass += 1) {
        await run(sevenYears(1))
        gone = await counts()
      }

      await save("retention-7-years.json", { quote_id: id, last_change: row!.last, before: kept, after: gone })
      c.expect(
        Object.values(gone).every((n) => n === 0),
        `at 7 years and a day: ${JSON.stringify(gone)}`
      )
      facts.push(
        `Order ${id} (last change ${row!.last}): kept at +7 years less a day (${JSON.stringify(kept)}); at +7 years and a day every table is empty for it (${tables.map(([t]) => t).join(", ")})`
      )
    }
  )

  facts.push("Skipped: a real draw at a Quest PSC with a real order (needs a person and a blood draw).")
  await shapesChecked(shapes)
} finally {
  await save("mcp-transcript.json", transcript)
  await save("webhook-deliveries.json", received)
  void receiver.stop(true)
  stop()
}

await finish("What happened")
