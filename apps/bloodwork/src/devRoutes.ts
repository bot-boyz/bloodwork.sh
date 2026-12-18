// The dev seams, routed only under `alchemy dev` (`NODE_ENV=development`, `DevMode`): the cluster probe, paying and
// moving an order through the dev seams instead of a rail or the lab, the orders page's link, the MCP trace and the
// Pirsch stand-in. Every seam answers JSON; a request under /dev/workflow/, /dev/orders/ or /dev/orders-link/ that no
// seam takes is a 404.
import { Effect, Layer, Schema } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { bodyText } from "./errors.ts"
import { OrderTracking } from "./junction.ts"
import { DevMode } from "./mode.ts"
import { findOrder } from "./orderStore.ts"
import { checkPayable, settle } from "./ordering.ts"
import { Orders } from "./orders.ts"
import { ordersLink } from "./ordersPage.ts"
import { STAND_IN_PIRSCH, standInPirsch } from "./pirschStandIn.ts"
import { quoteById } from "./quotes.ts"
import { nativeRequest, respond } from "./routes.ts"
import { traceResponse } from "./trace.ts"
import {
  isSimulatedStatus,
  simulate,
  simulateAppointmentCancelled,
  simulateEta,
  simulateOrderCancelled,
  simulateTracking
} from "./webhooks.ts"

/** The seam's `:id` (a run's or a quote's id, or an email's hash). */
const id = Effect.map(HttpRouter.params, (params) => params.id ?? "")

/** The request's query parameter `name`. */
const query = (name: string) => Effect.map(nativeRequest, (request) => new URL(request.url).searchParams.get(name))

const notFound = HttpServerResponse.empty({ status: 404 })

/** A seam's JSON answer: `body`, with `status`. */
const json = <A>(body: A, status = 200) => HttpServerResponse.json(body, { status })

const NO_ORDER = { error: "no Junction order yet" }

/** The quote's Junction order id, once there is one. */
const junctionOrder = Effect.flatMap(id, (quoteId) =>
  Effect.map(findOrder(quoteId), (order) => order?.junction_order_id ?? undefined)
)

/**
 * `POST /dev/workflow/<id>/start?wait=<s>`: starts the cluster probe (e2e/bloodwork-cluster.ts), which sleeps `wait`
 * seconds (default 30) between its steps.
 */
const probeStart = Effect.gen(function* () {
  const wait = yield* Schema.decodeEffect(Schema.FiniteFromString)((yield* query("wait")) ?? "30")

  return yield* json({ executionId: yield* (yield* Orders).probe.start(yield* id, wait) })
})

/** `POST /dev/workflow/<id>/signal`: the probe's `Drawn`. */
const probeSignal = Effect.gen(function* () {
  yield* (yield* Orders).probe.drawn(yield* id, new Date().toISOString())

  return yield* json({ signalled: true })
})

/** `GET /dev/workflow/<id>`: the probe's run. */
const probeStatus = Effect.gen(function* () {
  return yield* json(yield* (yield* Orders).probe.status(yield* id))
})

/** `POST /dev/orders-link/<emailHash>?ttl=<seconds>`: the orders page's link signed for `ttl` (a negative one expired). */
const signedOrdersLink = Effect.gen(function* () {
  const hash = yield* id
  const ttl = Number(yield* query("ttl"))

  if (!/^[0-9a-f]{64}$/.test(hash) || !Number.isSafeInteger(ttl)) return notFound

  return yield* json({ url: yield* ordersLink(hash, ttl) })
})

/**
 * `POST /dev/orders/<quoteId>/pay?rail=mpp` (or `rail=card&intent=<a paid test-mode PaymentIntent>`): settles the
 * quote's net price on that rail through `settle`, as a wallet payment or Checkout would, so the suites that need a
 * paid order skip the payment itself (e2e/bloodwork-payments.ts pays for real).
 */
const pay = Effect.gen(function* () {
  const rail = yield* query("rail")
  const intent = yield* query("intent")

  if ((rail !== "mpp" && rail !== "card") || (rail === "card" && !intent?.startsWith("pi_")))
    return yield* json({ error: "rail=mpp, or rail=card&intent=pi_…" }, 400)
  const quote = yield* quoteById(yield* id)
  yield* checkPayable(quote)

  const order = yield* settle(quote, {
    rail,
    id: rail === "card" ? intent! : `dev_${crypto.randomUUID()}`,
    amount_cents: rail === "card" ? quote.card_cents : quote.wallet_cents,
    payer: quote.email
  })

  return yield* json({ status: order.status, payment_id: order.payment_id })
})

const INTERPRETATIONS = ["normal", "abnormal", "critical"] as const

const isInterpretation = (value: string): value is (typeof INTERPRETATIONS)[number] =>
  INTERPRETATIONS.some((interpretation) => interpretation === value)

/**
 * `POST /dev/orders/<quoteId>/simulate?status=requisition_created|partial_results|completed&interpretation=normal|abnormal|critical`:
 * moves the quote's Junction order in the sandbox (default `requisition_created`), then hands the Junction webhook
 * handler the signed deliveries Junction would send (src/webhooks.ts `simulate`), which signal the run.
 */
const simulateRoute = Effect.gen(function* () {
  const orderId = yield* junctionOrder

  if (!orderId) return yield* json(NO_ORDER, 409)
  const status = (yield* query("status")) ?? "requisition_created"
  const asked = yield* query("interpretation")
  const interpretation = asked === null ? undefined : isInterpretation(asked) ? asked : null

  if (!isSimulatedStatus(status) || interpretation === null)
    return yield* json({ error: "unknown status or interpretation" }, 400)

  const webhooks = yield* simulate(orderId, yield* id, status, interpretation ? { interpretation } : {})

  return yield* json({ orderId, status, webhooks })
})

/**
 * `POST /dev/orders/<quoteId>/cancel-appointment`: cancels its appointment in the sandbox as a lab would and hands the
 * handler Junction's `labtest.appointment.updated`.
 */
const cancelAppointment = Effect.gen(function* () {
  const orderId = yield* junctionOrder

  return orderId ? yield* json(yield* simulateAppointmentCancelled(orderId, yield* id)) : yield* json(NO_ORDER, 409)
})

/**
 * `POST /dev/orders/<quoteId>/cancel-at-lab`: cancels the order itself in the sandbox, as the lab or Junction would,
 * and hands the handler its `labtest.order.updated`.
 */
const cancelAtLab = Effect.gen(function* () {
  const orderId = yield* junctionOrder

  return orderId ? yield* json(yield* simulateOrderCancelled(orderId, yield* id)) : yield* json(NO_ORDER, 409)
})

/**
 * `POST /dev/orders/<quoteId>/eta?expected_on=<date>&latest_on=<date>`: refreshes its tracking as if Junction's order
 * gave those dates (src/webhooks.ts `simulateEta`).
 */
const eta = Effect.gen(function* () {
  const orderId = yield* junctionOrder
  const expected = yield* query("expected_on")
  const latest = yield* query("latest_on")

  if (!orderId || !expected || !latest) return notFound

  return yield* json({ events: yield* simulateEta(orderId, yield* id, expected, latest) })
})

/**
 * `POST /dev/orders/<quoteId>/tracking` with a tracking snapshot as the JSON body (Junction's tracking object,
 * `order_id` left out): hands the handler the signed `labtest.order_tracking.updated` delivery Junction would send
 * (src/webhooks.ts `simulateTracking`).
 */
const tracking = Effect.gen(function* () {
  const orderId = yield* junctionOrder

  if (!orderId) return yield* json(NO_ORDER, 409)

  const body = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))(
    yield* bodyText(yield* nativeRequest)
  )

  const snapshot = yield* Schema.decodeUnknownEffect(OrderTracking)({ ...body, order_id: orderId })

  return yield* json(yield* simulateTracking(yield* id, snapshot))
})

/** `GET /dev/orders/<quoteId>`: the quote's run. */
const orderStatus = Effect.gen(function* () {
  return yield* json(yield* (yield* Orders).status(yield* id))
})

/** `/stand-ins/pirsch/*`: the Pirsch stand-in (src/pirschStandIn.ts). */
const pirsch = Effect.gen(function* () {
  const request = yield* nativeRequest

  return respond(yield* standInPirsch(request, new URL(request.url).pathname.slice(STAND_IN_PIRSCH.length)))
})

/** `GET /dev/trace?since=<ms>`: the MCP trace (src/trace.ts). */
const trace = Effect.map(nativeRequest, (request) => respond(traceResponse(new URL(request.url))))

const DevSeams = HttpRouter.addAll([
  HttpRouter.route("POST", "/dev/workflow/:id/start", probeStart),
  HttpRouter.route("POST", "/dev/workflow/:id/signal", probeSignal),
  HttpRouter.route("GET", "/dev/workflow/:id", probeStatus),
  HttpRouter.route("*", "/dev/workflow/*", notFound),
  HttpRouter.route("POST", "/dev/orders-link/:id", signedOrdersLink),
  HttpRouter.route("*", "/dev/orders-link/*", notFound),
  HttpRouter.route("POST", "/dev/orders/:id/pay", pay),
  HttpRouter.route("POST", "/dev/orders/:id/simulate", simulateRoute),
  HttpRouter.route("POST", "/dev/orders/:id/cancel-appointment", cancelAppointment),
  HttpRouter.route("POST", "/dev/orders/:id/cancel-at-lab", cancelAtLab),
  HttpRouter.route("POST", "/dev/orders/:id/eta", eta),
  HttpRouter.route("POST", "/dev/orders/:id/tracking", tracking),
  HttpRouter.route("GET", "/dev/orders/:id", orderStatus),
  HttpRouter.route("*", "/dev/orders/*", notFound),
  HttpRouter.route("GET", "/dev/trace", trace),
  HttpRouter.route("*", `${STAND_IN_PIRSCH}/*`, pirsch)
])

/** The dev seams' routes under `alchemy dev`; none deployed. */
export const DevRoutes = Layer.unwrap(Effect.map(DevMode, (dev) => (dev ? DevSeams : Layer.empty)))
