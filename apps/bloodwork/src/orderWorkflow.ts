// Every order runs as one durable workflow, keyed by its quote id. This module is the workflows' declarations (schemas
// and signals), which the Worker imports to start, read and signal runs; their implementations run on Effect Cluster's
// Durable Object pool (orderWorkflowLive.ts, probeWorkflowLive.ts), which the Worker never bundles.

import { Schema } from "effect"
import { DurableDeferred, Workflow } from "effect/workflow"

/** A step that failed for good; the workflow's compensations then cancel what it placed and refund the payment. */
export class OrderStepFailed extends Schema.TaggedError<OrderStepFailed>()("OrderStepFailed", {
  step: Schema.String,
  message: Schema.String
}) {}

/** A step that can't go on (its quote or order isn't there, or has nothing to book): the run fails with it at once. */
export class StepFailure extends Schema.TaggedError<StepFailure>()("StepFailure", { message: Schema.String }) {}

/** A step's try that failed in passing (Junction, Stripe, D1 or the email sender): the step is tried again. */
export class RetryableStepError extends Schema.TaggedError<RetryableStepError>()("RetryableStepError", {
  message: Schema.String
}) {}

export const orderWorkflowOptions = {
  payload: { quoteId: Schema.String },
  success: Schema.Struct({ quoteId: Schema.String, drawnAt: Schema.String, resultsAt: Schema.String }),
  error: OrderStepFailed,
  idempotencyKey: ({ quoteId }: { readonly quoteId: string }) => quoteId
}

/** The order workflow, as callers see it: the same name and schemas as the Cluster declaration that runs it. */
export const OrderWorkflow = Workflow.make("BloodworkOrder", orderWorkflowOptions)

/** Junction made the order's requisition, so its appointment can be booked: Junction's webhook signals it. */
export const RequisitionCreated = DurableDeferred.make("requisition-created", {
  success: Schema.Struct({ at: Schema.String })
})

/** The patient's sample was drawn: Junction's webhook signals it. */
export const Drawn = DurableDeferred.make("drawn", { success: Schema.Struct({ at: Schema.String }) })

/**
 * Junction's final results are in (partial results don't count): Junction's webhook signals it, with the patient's
 * signed links to the report and to the page that lets their agent read it (the pool has no signing secret).
 */
export const ResultsReady = DurableDeferred.make("results-ready", {
  success: Schema.Struct({ at: Schema.String, link: Schema.String, share: Schema.optionalKey(Schema.String) })
})

/** A finished probe step, as its activity stored it. */
export const Step = Schema.Struct({ step: Schema.String, at: Schema.Finite })

export const probeWorkflowOptions = {
  payload: { quoteId: Schema.String, requisitionWaitSeconds: Schema.Finite },
  success: Schema.Struct({ quoteId: Schema.String, steps: Schema.Array(Step), drawnAt: Schema.String }),
  idempotencyKey: ({ quoteId }: { readonly quoteId: string }) => quoteId
}

/**
 * A dev-only workflow on the same pool with placeholder steps and a durable sleep, which e2e/bloodwork-cluster.ts
 * restarts the stack under to prove a run survives it. It ends on its own `Drawn`.
 */
export const ProbeWorkflow = Workflow.make("BloodworkClusterProbe", probeWorkflowOptions)
