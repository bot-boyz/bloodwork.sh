// Whether the Worker runs under `alchemy dev`: `NODE_ENV=development`, which bindings.ts sets only there; it opens the
// dev seams and the Pirsch stand-in. On the order pool, whose environment is its workflow's captured config,
// `alchemy dev` sets `ALCHEMY_DEV` instead (`poolLayer`).
import { Config, Context, Effect, Layer, Option } from "effect"

export class DevMode extends Context.Service<DevMode, boolean>()("bloodwork/DevMode") {
  static readonly make = Effect.gen(function* () {
    return (yield* Config.String("NODE_ENV").pipe(Config.withDefault(""))) === "development"
  })

  static readonly layer = Layer.effect(this, this.make)

  /** The pool's: `ALCHEMY_DEV` set at all (the pool unpacks it into `process.env`), which a deploy leaves unset. */
  static readonly poolLayer = Layer.effect(
    this,
    Effect.gen(function* () {
      return Option.isSome(yield* Config.option(Config.String("ALCHEMY_DEV")))
    })
  )
}
