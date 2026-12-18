// The Worker's client for order workflows: starts, reads, signals and interrupts runs on the Effect Cluster pool that
// runs them (orderWorkflowLive.ts), through the pool Worker's gateway (the `ORDERS_POOL` service binding, bearer
// `ORDERS_TOKEN`). A run's execution id is derived from its quote id, so a webhook needs only the quote id to signal it.
//
// `@alchemy.run/effect-cluster` gives this client only to Workers on alchemy's own Effect runtime (`yield*` the
// workflow), and keeps its gateway protocol internal (`internal/WorkflowGateway.ts`), so this is a copy of that
// protocol's four RPCs for 2.0.0-beta.87 (pinned exactly): payloads, results and signals cross as JSON, encoded with the
// workflow's own schemas.

import { decodeResult, encodeExit, payloadCodec } from "alchemy/WorkflowEncoding"
import { Cause, Context, Data, Effect, Exit, Layer, Schema } from "effect"
import { WorkerEnvironment } from "effect-cf"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { Rpc, RpcClient, type RpcClientError, RpcGroup, RpcSerialization } from "effect/rpc"
import type { DurableDeferred, Workflow } from "effect/workflow"
import { Drawn, OrderWorkflow, ProbeWorkflow, RequisitionCreated, ResultsReady } from "./orderWorkflow.ts"

const Run = { workflow: Schema.String, executionId: Schema.String }

class WorkflowRpcs extends RpcGroup.make(
  Rpc.make("Workflow.Start", { payload: { ...Run, payload: Schema.Unknown } }),
  Rpc.make("Workflow.Poll", {
    payload: Run,
    success: Schema.Struct({
      state: Schema.Literals(["none", "suspended", "complete"]),
      result: Schema.optional(Schema.String)
    })
  }),
  Rpc.make("Workflow.Interrupt", { payload: Run }),
  Rpc.make("Workflow.Signal", { payload: { ...Run, name: Schema.String, exit: Schema.String } })
) {}

/** Where a run is. */
export type RunStatus = Data.TaggedEnum<{
  NotStarted: Record<never, never>
  Running: Record<never, never>
  Completed: { readonly result: unknown }
  Failed: { readonly cause: string }
}>

export const RunStatus = Data.taggedEnum<RunStatus>()

/** The order pool couldn't be reached, refused a call, or answered something its workflow's schemas don't decode. */
export class OrdersPoolError extends Schema.TaggedError<OrdersPoolError>()("OrdersPoolError", {
  message: Schema.String,
  cause: Schema.Defect()
}) {}

type AnyWorkflow = Workflow.Any

/** What `call` sends: the gateway's RPCs. */
type Gateway = RpcClient.FromGroup<typeof WorkflowRpcs, RpcClientError.RpcClientError>

/** The order workflows, as the Worker calls them. */
export interface OrdersClient {
  /** Start the quote's order run, or leave the one already started (the quote id is its idempotency key). */
  readonly start: (quoteId: string) => Effect.Effect<string, OrdersPoolError>
  readonly status: (quoteId: string) => Effect.Effect<RunStatus, OrdersPoolError>
  /** Junction made the order's requisition: completes the run's `RequisitionCreated` deferred. */
  readonly requisitionCreated: (quoteId: string, at: string) => Effect.Effect<void, OrdersPoolError>
  /** Junction's webhook says the sample was drawn: completes the run's `Drawn` deferred. */
  readonly drawn: (quoteId: string, at: string) => Effect.Effect<void, OrdersPoolError>
  /**
   * Junction's final results are in: completes `ResultsReady` with the patient's signed links to the report and to the
   * page that lets their agent read it.
   */
  readonly resultsReady: (
    quoteId: string,
    at: string,
    link: string,
    share: string
  ) => Effect.Effect<void, OrdersPoolError>
  /** Stops the run (cancel_order). Its compensations then run, and find the order already cancelled. */
  readonly interrupt: (quoteId: string) => Effect.Effect<void, OrdersPoolError>
  /** The dev-only cluster probe (e2e/bloodwork-cluster.ts). */
  readonly probe: {
    readonly start: (id: string, waitSeconds: number) => Effect.Effect<string, OrdersPoolError>
    readonly status: (id: string) => Effect.Effect<RunStatus, OrdersPoolError>
    readonly drawn: (id: string, at: string) => Effect.Effect<void, OrdersPoolError>
  }
}

/** A failed gateway call, as an `OrdersPoolError` naming what it was. */
const poolFailed = (what: string) => (cause: unknown) =>
  new OrdersPoolError({ message: `The order pool's ${what} failed`, cause })

/**
 * The gateway's RPC protocol over the `ORDERS_POOL` service binding, which answers whatever the host (the gateway serves
 * its RPCs on /rpc). The binding is read per call, so a Worker without the pool (bloodwork-site's standalone build and
 * its prerendering) still builds. Its HTTP client is `fresh`: the Worker's own (services.ts) is memoized in the same
 * build, and it captured no `Fetch`.
 */
const make = Effect.gen(function* () {
  const env = yield* WorkerEnvironment

  const protocol = RpcClient.layerProtocolHttp({
    url: "https://orders-pool/rpc",
    transformClient: HttpClient.mapRequest(HttpClientRequest.bearerToken(env.ORDERS_TOKEN))
  }).pipe(
    Layer.provide([Layer.fresh(FetchHttpClient.layer), RpcSerialization.layerNdjson]),
    // SAFETY: a service binding's fetch is workerd's fetch; only Bun's `preconnect` extra is missing from its type.
    Layer.provide(
      Layer.succeed(FetchHttpClient.Fetch, ((input, init) => env.ORDERS_POOL.fetch(input, init)) as typeof fetch)
    )
  )

  const call = <A, E>(use: (client: Gateway) => Effect.Effect<A, E>) =>
    Effect.flatMap(RpcClient.make(WorkflowRpcs), use).pipe(Effect.scoped, Effect.provide(protocol))

  const start = <W extends AnyWorkflow>(workflow: W, payload: W["payloadSchema"]["Type"]) =>
    Effect.gen(function* () {
      const encoded = yield* Schema.encodeEffect(payloadCodec(workflow))(payload)
      const executionId = yield* workflow.executionId(payload)
      yield* call((client) => client["Workflow.Start"]({ workflow: workflow._tag, executionId, payload: encoded }))

      return executionId
    }).pipe(Effect.mapError(poolFailed("start")), Effect.withSpan("Orders.start"))

  const status = <W extends AnyWorkflow>(workflow: W, payload: W["payloadSchema"]["Type"]) =>
    Effect.gen(function* () {
      const executionId = yield* workflow.executionId(payload)
      const reply = yield* call((client) => client["Workflow.Poll"]({ workflow: workflow._tag, executionId }))

      if (reply.state === "none") return RunStatus.NotStarted()

      if (reply.state === "suspended") return RunStatus.Running()

      const { exit } = yield* decodeResult(workflow, reply.result ?? "null")

      return Exit.isSuccess(exit)
        ? RunStatus.Completed({ result: exit.value })
        : RunStatus.Failed({ cause: Cause.pretty(exit.cause) })
    }).pipe(Effect.mapError(poolFailed("poll")), Effect.withSpan("Orders.status"))

  const signal = <W extends AnyWorkflow, A>(
    workflow: W,
    payload: W["payloadSchema"]["Type"],
    deferred: DurableDeferred.DurableDeferred<Schema.Codec<A, unknown>>,
    value: A
  ) =>
    Effect.gen(function* () {
      const executionId = yield* workflow.executionId(payload)
      const encoded = yield* Schema.encodeEffect(Schema.toCodecJson(deferred.successSchema))(value)
      const exit = yield* encodeExit(Exit.succeed(encoded))
      yield* call((client) =>
        client["Workflow.Signal"]({ workflow: workflow._tag, executionId, name: deferred.name, exit })
      )
    }).pipe(Effect.mapError(poolFailed(`${deferred.name} signal`)), Effect.withSpan("Orders.signal"))

  const order = (quoteId: string) => ({ quoteId })

  return {
    start: (quoteId) => start(OrderWorkflow, order(quoteId)),
    status: (quoteId) => status(OrderWorkflow, order(quoteId)),
    requisitionCreated: (quoteId, at) => signal(OrderWorkflow, order(quoteId), RequisitionCreated, { at }),
    drawn: (quoteId, at) => signal(OrderWorkflow, order(quoteId), Drawn, { at }),
    resultsReady: (quoteId, at, link, share) =>
      signal(OrderWorkflow, order(quoteId), ResultsReady, { at, link, share }),
    interrupt: (quoteId) =>
      Effect.flatMap(OrderWorkflow.executionId(order(quoteId)), (executionId) =>
        call((client) => client["Workflow.Interrupt"]({ workflow: OrderWorkflow._tag, executionId }))
      ).pipe(Effect.mapError(poolFailed("interrupt")), Effect.withSpan("Orders.interrupt")),
    probe: {
      start: (id, waitSeconds) => start(ProbeWorkflow, { quoteId: id, requisitionWaitSeconds: waitSeconds }),
      status: (id) => status(ProbeWorkflow, { quoteId: id, requisitionWaitSeconds: 0 }),
      drawn: (id, at) => signal(ProbeWorkflow, { quoteId: id, requisitionWaitSeconds: 0 }, Drawn, { at })
    }
  } satisfies OrdersClient
})

export class Orders extends Context.Service<Orders, OrdersClient>()("bloodwork/Orders") {
  static readonly make = make

  /** Needs effect-cf's `WorkerEnvironment`. */
  static readonly layer = Layer.effect(this, this.make)
}
