// The cluster probe's implementation (orderWorkflow.ts `ProbeWorkflow`), on the order pool: placeholder steps that log
// when they run (a replay reads their stored result and doesn't), a durable sleep between them, then its `Drawn`.
// e2e/bloodwork-cluster.ts kills the stack during the sleep and checks each step ran exactly once. The sleep is durable
// only above `inMemoryThreshold` (60 s by default; below it Effect sleeps in memory), so its threshold is 0.

import * as Cluster from "@alchemy.run/effect-cluster"
import { Effect } from "effect"
import { Activity, DurableClock, DurableDeferred, Workflow } from "effect/workflow"
import { Drawn, probeWorkflowOptions, Step } from "./orderWorkflow.ts"
import { Pool } from "./orderWorkflowLive.ts"

const step = (name: string, quoteId: string) =>
  Activity.make({
    name,
    success: Step,
    execute: Effect.gen(function* () {
      yield* Effect.log(`bloodwork-activity ${name} quote=${quoteId}`)

      return { step: name, at: Date.now() }
    })
  })

export default class ProbeWorkflowLive extends Cluster.Workflow<ProbeWorkflowLive>()(
  "BloodworkClusterProbe",
  probeWorkflowOptions,
  { main: import.meta.url },
  Effect.succeed(
    Effect.fn("ProbeWorkflow")(function* ({ quoteId, requisitionWaitSeconds }) {
      const created = yield* step("createJunctionOrder", quoteId).pipe(
        Workflow.withCompensation(() => Effect.log(`bloodwork-compensate createJunctionOrder quote=${quoteId}`))
      )

      yield* DurableClock.sleep({
        name: "requisition",
        duration: `${requisitionWaitSeconds} seconds`,
        inMemoryThreshold: 0
      })
      const booked = yield* step("bookSlot", quoteId)
      const emailed = yield* step("emailRequisition", quoteId)
      const drawn = yield* DurableDeferred.await(Drawn)
      yield* Effect.log(`bloodwork-workflow done quote=${quoteId}`)

      return { quoteId, steps: [created, booked, emailed], drawnAt: drawn.at }
    })
  ).pipe(Effect.provide(Pool))
) {}
