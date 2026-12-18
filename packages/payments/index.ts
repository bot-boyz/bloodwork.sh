// The payment rails bloodwork accepts, as effect-monetization's `Monetization` layer: MPP
// (https://mpp.dev; a USD stablecoin on Tempo) and x402 (https://x402.org; USDC on Base), both to the product's own
// wallet. A product passes its wallet only where it takes payments; without one, no rail opens.
//
// MPP binds each challenge to its terms with the product's secret key and keeps replay markers in the product's
// database (`mppx_store`, which mppx creates), through its Effect `SqlClient`. x402 is settled by Coinbase CDP's facilitator (cdp.ts), on Base or Base Sepolia,
// so it opens only where the product has a CDP API key.
//
// MPP also takes a card by Stripe shared payment token (SPT; mppx's `stripe.spt`, method `stripe`), where the product
// has a Stripe profile: the payer's platform issues a token scoped to that profile, and mppx charges it as a
// PaymentIntent on the product's Stripe account (its idempotency key is the challenge and the token, so a credential
// charges once). It's charged `Price.methods["stripe/charge"]` where the price gives one, else `amount`.
//
// Which rails open is `RailsConfig`, read from the product Worker's bindings, which every product's bindings.ts names
// alike: `WALLET`, `MPP_SECRET_KEY`, `COINBASE_API_KEY_ID`/`_SECRET`, `STRIPE_PROFILE_ID` and `STRIPE_SECRET_KEY`.
import { Config, Context, Effect, Layer, Redacted } from "effect"
import { Monetization } from "effect-monetization"
import { Mpp } from "effect-monetization/mpp"
import { X402 } from "effect-monetization/x402"
import { FetchHttpClient } from "effect/http"
import type { SqlClient } from "effect/sql"
import { Store, stripe, tempo } from "mppx/server"
import { cdpFacilitator } from "./cdp.ts"

const optional = (name: string) => Config.NonEmptyString(name).pipe(Config.withDefault(undefined))

/** Which rails a product opens, from its Worker's bindings. */
export class RailsConfig extends Context.Service<
  RailsConfig,
  {
    /**
     * The product's receiving address (`WALLET`), on Tempo and Base alike, and the key binding MPP challenges to their
     * terms (`MPP_SECRET_KEY`, read only with a wallet); unset, no rail opens.
     */
    readonly wallet: { readonly address: `0x${string}`; readonly mppSecretKey: Redacted.Redacted<string> } | undefined
    /**
     * The CDP API key x402's facilitator takes (`COINBASE_API_KEY_ID`, and its Ed25519 secret `COINBASE_API_KEY_SECRET`);
     * unset, x402 stays closed.
     */
    readonly cdp: { readonly id: string; readonly secret: Redacted.Redacted<string> } | undefined
    /**
     * The Stripe account SPTs are charged on (`STRIPE_SECRET_KEY`; test mode or live is the key's) and its Stripe
     * profile (`STRIPE_PROFILE_ID`, `profile_…`), which payers' platforms scope tokens to; unset, SPTs stay closed.
     */
    readonly stripe: { readonly secretKey: Redacted.Redacted<string>; readonly profileId: string } | undefined
  }
>()("payments/RailsConfig") {
  static readonly make = Effect.gen(function* () {
    const cdpId = yield* optional("COINBASE_API_KEY_ID")
    const cdpSecret = yield* Config.Redacted("COINBASE_API_KEY_SECRET").pipe(Config.withDefault(undefined))
    const profileId = yield* optional("STRIPE_PROFILE_ID")
    const address = yield* optional("WALLET")

    return {
      wallet:
        address === undefined
          ? undefined
          : // SAFETY: a product's wallet is a 0x address (its bindings.ts).
            { address: address as `0x${string}`, mppSecretKey: yield* Config.Redacted("MPP_SECRET_KEY") },
      cdp: cdpId && cdpSecret ? { id: cdpId, secret: cdpSecret } : undefined,
      stripe: profileId ? { secretKey: yield* Config.Redacted("STRIPE_SECRET_KEY"), profileId } : undefined
    }
  })

  static readonly layer = Layer.effect(this, this.make)
}

export interface RailsOptions extends Readonly<typeof RailsConfig.Service> {
  /** The host payments are made to, which MPP names in its challenges (`mcp.bloodwork.sh`). */
  readonly realm: string
  /** The database mppx keeps replay markers in (SQLite's dialect: D1). */
  readonly sql: SqlClient.SqlClient
  /** Tempo's testnet and Base Sepolia instead of mainnet. */
  readonly testnet: boolean
}

/**
 * mppx's SQL store over `sql`. mppx calls a store with Promises, so each of its statements runs as one: the one place
 * the rails run an Effect themselves.
 */
const store = (sql: SqlClient.SqlClient) =>
  Store.sql({
    dialect: "sqlite",
    query: (text, params) => Effect.runPromise(Effect.map(sql.unsafe<Store.sql.Row>(text, params), (rows) => [...rows]))
  })

/**
 * `Monetization` with the product's rails registered. A payer holding MACH (a Tempo wallet funded by card) may pay
 * with it over MPP; the product still receives the stablecoin.
 */
export const rails = (options: RailsOptions): Layer.Layer<Monetization, Config.ConfigError> => {
  const wallet = options.wallet

  if (wallet === undefined) return Monetization.layer

  const mpp = Mpp.layer({
    methods: [
      tempo.charge({
        recipient: wallet.address,
        testnet: options.testnet,
        store: store(options.sql),
        machineTokenEnabled: true
      }),
      ...(options.stripe === undefined
        ? []
        : [
            stripe.spt({
              secretKey: Redacted.value(options.stripe.secretKey),
              networkId: options.stripe.profileId,
              paymentMethodTypes: ["card"],
              currency: "usd",
              decimals: 2
            })
          ])
    ],
    secretKey: wallet.mppSecretKey,
    realm: options.realm
  })

  const open =
    options.cdp === undefined
      ? mpp
      : Layer.mergeAll(
          mpp,
          X402.layer({
            recipient: wallet.address,
            network: options.testnet ? "eip155:84532" : "eip155:8453",
            facilitator: cdpFacilitator({ id: options.cdp.id, secret: options.cdp.secret })
          }).pipe(Layer.provide(FetchHttpClient.layer))
        )

  return open.pipe(Layer.provideMerge(Monetization.layer))
}

/**
 * `rails` opened from `RailsConfig`, which it provides too (a product's MCP server says whether a card pays from its
 * `stripe`).
 */
export const railsFromConfig = (options: Pick<RailsOptions, "realm" | "sql" | "testnet">) =>
  Layer.unwrap(
    Effect.gen(function* () {
      return rails({ ...(yield* RailsConfig), ...options })
    })
  ).pipe(Layer.provideMerge(RailsConfig.layer))
