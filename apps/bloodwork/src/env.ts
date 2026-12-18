// The Worker's bindings, as bindings.ts declares them: a binding removed there stops compiling here. `ASSETS` comes
// from the Worker's `assets`, and `ORDERS_POOL` is bound outside `env`, so InferEnv can't see either.
import type { BloodworkEnv } from "../bindings.ts"

declare global {
  namespace Cloudflare {
    interface Env extends BloodworkEnv {
      readonly ASSETS: Fetcher
      /** The order workflow pool's Worker (bindings.ts `bindOrderPool`). */
      readonly ORDERS_POOL: Fetcher
    }
  }
}
