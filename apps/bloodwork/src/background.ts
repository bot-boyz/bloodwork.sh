// Work done after the response, under the Worker's `waitUntil` (or the pool's Durable Object's): analytics and webhook
// deliveries, which must never hold up or fail the request that caused them. A failure is logged and goes no further.
import { waitUntil } from "cloudflare:workers"
import { Cause, Effect } from "effect"

/** Runs `effect` with the caller's services once the response is sent; its failure is only logged. */
export const background = <A, E, R>(what: string, effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Effect.context<R>(), (context) =>
    Effect.sync(() =>
      waitUntil(
        Effect.runPromiseWith(context)(
          effect.pipe(
            Effect.asVoid,
            Effect.catchCause((cause) => Effect.logError(`${what} failed`, Cause.squash(cause)))
          )
        )
      )
    )
  )
