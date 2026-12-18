// A Worker's Effect runtime, built in its isolate's first request, without failing the requests that arrive meanwhile.
import { Effect } from "effect"

/** How long a request waits for another request's build before it goes ahead anyway, 5 ms at a time. */
const BUILD_WAIT_MS = 10_000

const TICK_MS = 5

/**
 * effect-cf's `Worker.makeFetchHandler` builds its layer in the isolate's first request. A request arriving meanwhile (a
 * page's two images, a burst of scanner requests on a cold isolate) would await that build, which waits on the first
 * request's I/O; workerd then sees a request with nothing of its own to wait for and cancels it as hung (a 500). So it
 * waits on its own timer until the build is done.
 *
 * Wrap the handler's `fetch` in `fetch`, and call `built` from its fetch effect once the layer's service is in hand.
 * The wrapper is the Worker's exported fetch, so it runs its waiting as a Promise; once built, it's the handler's own
 * fetch. While one request is `building`, another waits on the build tick by tick, until it's done or BUILD_WAIT_MS
 * have passed; a failed build lets the next request build instead of waiting.
 */
export const coldStart = () => {
  let built = false
  let building = false

  const awaitBuild = Effect.sleep(`${TICK_MS} millis`).pipe(
    Effect.repeat({ while: () => !built, times: BUILD_WAIT_MS / TICK_MS - 1 })
  )

  return {
    built: () => {
      built = true
    },
    fetch:
      <Args extends ReadonlyArray<unknown>>(fetch: (...args: Args) => Promise<Response>) =>
      (...args: Args): Promise<Response> => {
        const answer = Effect.promise(() => fetch(...args))

        if (built) return fetch(...args)

        if (building) return Effect.runPromise(Effect.andThen(awaitBuild, answer))
        building = true

        return Effect.runPromise(
          Effect.ensuring(
            answer,
            Effect.sync(() => {
              building = false
            })
          )
        )
      }
  }
}
