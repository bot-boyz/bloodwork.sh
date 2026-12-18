// The order workflow's implementation, on Effect Cluster's Cloudflare host (`@alchemy.run/effect-cluster`): the pool is
// its own Worker, and each run is one Durable Object whose SQLite journals its activities and deferreds. A run replays
// from the top, and a finished activity returns its stored result, so a restart resumes at the next step.
//
// A run, keyed by its quote: the payment (whose compensation refunds it) → the Junction order (whose compensation
// cancels it) → wait for `RequisitionCreated` → book the time → email the patient → wait for `Drawn` → wait for
// `ResultsReady` → email the patient that results are ready (and append `results.ready`). A step that fails
// for good fails the run, and the compensations undo what was done. On Junction's sandbox, a wait not signalled within
// two minutes moves the order on itself (`advanceSandbox`), since nothing there does. The steps are orderSteps.ts,
// loaded on the pool as a run calls them: the stack imports this module and runs its construction (reading its
// config) while deploying, and can't load `cloudflare:workers`.

import * as Cluster from "@alchemy.run/effect-cluster"
import * as ClusterCloudflare from "@alchemy.run/effect-cluster/Cloudflare"
import { Cause, Config, Effect, Predicate, type Redacted, Schedule, Schema } from "effect"
import { Activity, DurableClock, DurableDeferred, Workflow } from "effect/workflow"
import type { OrderStatus } from "./orderStore.ts"
import {
  Drawn,
  OrderStepFailed,
  orderWorkflowOptions,
  RequisitionCreated,
  ResultsReady,
  type RetryableStepError,
  type StepFailure
} from "./orderWorkflow.ts"

/** The Durable Object pool bloodwork's Cluster classes run on. */
export const Pool = ClusterCloudflare.DurableObjectPool("Orders")

const Payment = Schema.Struct({
  rail: Schema.String,
  id: Schema.String,
  amount_cents: Schema.Finite,
  payer: Schema.NullOr(Schema.String)
})

const Placed = Schema.Struct({ userId: Schema.String, orderId: Schema.String })

const Booked = Schema.Struct({ id: Schema.String, start: Schema.String })

/** What the steps get from the workflow's construction: Junction's and Stripe's keys, and the site's origin. */
export interface Settings {
  readonly junctionKey: Redacted.Redacted
  readonly stripeKey: Redacted.Redacted
  /** The site's origin, for the links in emails. */
  readonly origin: string
}

type StepError = StepFailure | RetryableStepError

/**
 * orderSteps.ts's steps, each with its services provided. Declared here rather than inferred from the module, whose
 * types reach the Worker's environment (src/env.ts), which bindings.ts derives from this module.
 */
export interface Steps {
  readonly paymentOf: (quoteId: string) => Effect.Effect<typeof Payment.Type, StepError>
  readonly refundPayment: (quoteId: string, why: string) => Effect.Effect<void, StepError>
  readonly createJunctionOrder: (quoteId: string) => Effect.Effect<typeof Placed.Type, StepError>
  readonly cancelJunctionOrder: (quoteId: string, orderId: string) => Effect.Effect<void, StepError>
  readonly bookSlot: (quoteId: string, orderId: string) => Effect.Effect<typeof Booked.Type, StepError>
  readonly emailRequisition: (quoteId: string, orderId: string) => Effect.Effect<string, StepError>
  readonly emailResults: (
    quoteId: string,
    results: { readonly at: string; readonly link: string; readonly share?: string }
  ) => Effect.Effect<string, StepError>
  readonly advanceSandbox: (quoteId: string, from: ReadonlyArray<OrderStatus>) => Effect.Effect<string>
}

/** orderSteps.ts, as this module loads it. */
interface StepsModule {
  readonly make: (settings: Settings) => Steps
}

/**
 * A step as an activity's effect: retried twice, 3 seconds apart, on a passing failure (Junction or Stripe
 * unreachable), and failed for good as `OrderStepFailed` (a `StepFailure` isn't retried).
 */
const attempt = <A>(step: string, execute: Effect.Effect<A, StepError>) =>
  execute.pipe(
    Effect.retry({
      times: 2,
      schedule: Schedule.spaced("3 seconds"),
      while: (error) => Predicate.isTagged(error, "RetryableStepError")
    }),
    Effect.mapError(({ message }) => new OrderStepFailed({ step, message }))
  )

/** A compensation: whatever comes of it, the run's undoing goes on, so its failure is logged. */
const compensate = (quoteId: string, what: string, undo: Effect.Effect<void, StepError>) =>
  undo.pipe(Effect.catch((error) => Effect.logError(`quote ${quoteId}: ${what}`, error)))

/**
 * The settings, read once per runner (the deploy captures them into the pool's environment). The origin is the stage's
 * (bindings.ts STAGES); under `alchemy dev`, the tunnel's when it runs on one (BLOODWORK_TUNNEL), else the dev server.
 */
const settings = Effect.gen(function* () {
  const dev = yield* Config.Boolean("ALCHEMY_DEV").pipe(Config.withDefault(false))

  const result: Settings = {
    junctionKey: yield* Config.Redacted("JUNCTION_API_KEY"),
    stripeKey: yield* Config.Redacted("BLOODWORK_STRIPE_SECRET_KEY"),
    origin: yield* Config.String("VITE_BLOODWORK_ORIGIN").pipe(
      Config.withDefault(dev ? "http://localhost:8710" : "https://bloodwork.sh")
    )
  }

  return result
})

/** The steps for the runner's settings, from orderSteps.ts, loaded at run time (the runtime caches the module). */
const stepsFor = (config: Settings) =>
  Effect.map(
    Effect.promise((): Promise<StepsModule> => import("./orderSteps.ts")),
    (module) => module.make(config)
  )

/**
 * Waits for the signal, raced durably against two minutes' sleep and then moving the order on past `from` (which sends
 * the same signal), since Junction's sandbox never moves it; a step simulated by hand still lands at once.
 */
const signalled = <S extends Schema.Top>(
  steps: Effect.Effect<Steps>,
  quoteId: string,
  deferred: DurableDeferred.DurableDeferred<S>,
  name: string,
  from: ReadonlyArray<OrderStatus>
) =>
  DurableDeferred.raceAll({
    name: `sandbox-${name}`,
    success: deferred.successSchema,
    error: Schema.Never,
    effects: [
      DurableDeferred.await(deferred),
      DurableClock.sleep({ name: `sandbox-${name}`, duration: "2 minutes" }).pipe(
        Effect.andThen(
          Activity.make({
            name: `sandbox-${name}`,
            success: Schema.String,
            execute: Effect.flatMap(steps, (s) => s.advanceSandbox(quoteId, from))
          })
        ),
        Effect.andThen(DurableDeferred.await(deferred))
      )
    ]
  })

export default class OrderWorkflowLive extends Cluster.Workflow<OrderWorkflowLive>()(
  "BloodworkOrder",
  orderWorkflowOptions,
  { main: import.meta.url },
  Effect.gen(function* () {
    const steps = stepsFor(yield* settings)

    return Effect.fn("OrderWorkflow")(function* ({ quoteId }) {
      yield* Activity.make({
        name: "payment",
        success: Payment,
        error: OrderStepFailed,
        execute: attempt(
          "payment",
          Effect.flatMap(steps, (s) => s.paymentOf(quoteId))
        )
      }).pipe(
        Workflow.withCompensation((_, cause) =>
          compensate(
            quoteId,
            "the payment wasn't refunded",
            Effect.flatMap(steps, (s) =>
              s.refundPayment(quoteId, Cause.pretty(cause).split("\n")[0] ?? "the workflow failed")
            )
          )
        )
      )

      const placed = yield* Activity.make({
        name: "createJunctionOrder",
        success: Placed,
        error: OrderStepFailed,
        execute: attempt(
          "createJunctionOrder",
          Effect.flatMap(steps, (s) => s.createJunctionOrder(quoteId))
        )
      }).pipe(
        Workflow.withCompensation((order) =>
          compensate(
            quoteId,
            "the Junction order wasn't cancelled",
            Effect.flatMap(steps, (s) => s.cancelJunctionOrder(quoteId, order.orderId))
          )
        )
      )

      yield* signalled(steps, quoteId, RequisitionCreated, "requisition", ["paid", "ordered"])

      yield* Activity.make({
        name: "bookSlot",
        success: Booked,
        error: OrderStepFailed,
        execute: attempt(
          "bookSlot",
          Effect.flatMap(steps, (s) => s.bookSlot(quoteId, placed.orderId))
        )
      })

      yield* Activity.make({
        name: "emailRequisition",
        success: Schema.String,
        error: OrderStepFailed,
        execute: attempt(
          "emailRequisition",
          Effect.flatMap(steps, (s) => s.emailRequisition(quoteId, placed.orderId))
        )
      })

      const drawn = yield* signalled(steps, quoteId, Drawn, "drawn", ["booked"])
      const results = yield* signalled(steps, quoteId, ResultsReady, "results", ["drawn"])

      yield* Activity.make({
        name: "emailResults",
        success: Schema.String,
        error: OrderStepFailed,
        execute: attempt(
          "emailResults",
          Effect.flatMap(steps, (s) => s.emailResults(quoteId, results))
        )
      })

      return { quoteId, drawnAt: drawn.at, resultsAt: results.at }
    })
  }).pipe(Effect.provide(Pool))
) {}
