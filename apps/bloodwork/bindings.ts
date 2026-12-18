// The bloodwork Worker's bindings, which alchemy.run.ts gives it; src/env.ts types the Worker's `env` from them
// (`Cloudflare.InferEnv`), so a binding removed here stops compiling where it's used. `ASSETS` comes from the Worker's
// `assets` (src/env.ts types it).
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Cluster from "@alchemy.run/effect-cluster"
import * as Alchemy from "alchemy"
import * as Output from "alchemy/Output"
import { Stack } from "alchemy/Stack"
import { Config, Effect, Redacted } from "effect"
import { feedbackDatabase } from "mcp-feedback/binding"
import OrderWorkflowLive from "./src/orderWorkflowLive.ts"
import ProbeWorkflowLive from "./src/probeWorkflowLive.ts"
import { DEV_JUNCTION_WEBHOOK_SECRET } from "./src/standardWebhooks.ts"

/** The deploying environment's `name`; unset or empty, undefined. */
const optional = (name: string) => Config.NonEmptyString(name).pipe(Config.withDefault(undefined))

/** The deploying environment's `name` is "true". */
const flag = (name: string) =>
  Config.String(name).pipe(
    Config.map((value) => value === "true"),
    Config.withDefault(false)
  )

/** The dev server's port under `alchemy dev`. */
export const DEV_PORT = 8710

/**
 * The dev server's public origin through the named tunnel (tunnel.run.ts): `alchemy dev` runs on it instead of
 * localhost when the environment has `BLOODWORK_TUNNEL=true` (`bun run dev:tunnel`), so llms.txt, the
 * pages, tool results and emails all point at dev.bloodwork.sh and mcp-dev.bloodwork.sh.
 */
export const DEV_ORIGIN = "https://dev.bloodwork.sh"

/**
 * The tunnel's MCP host: one level under bloodwork.sh, which the zone's certificate (*.bloodwork.sh) covers, where
 * `mcp.dev.bloodwork.sh` would need a certificate of its own (bloodwork-site's content.ts `MCP_URL`).
 */
export const DEV_MCP_ORIGIN = "https://mcp-dev.bloodwork.sh"

interface StageConfig {
  /** The site's origin; the MCP server is at `mcp.` its host (content.ts `MCP_URL`). */
  readonly origin: string
  /** Whether Pirsch counts it (pa.js on the pages and the Worker's server-side events). */
  readonly analytics: boolean
}

/**
 * Each deployed stage of bloodwork, every one in sandbox mode (Junction's sandbox, Stripe's test mode, testnet
 * wallets). Under `alchemy dev` (whose stage isn't listed) the Worker runs on the dev server's origin, and deploying any
 * other unlisted stage fails.
 */
const STAGES: Partial<Record<string, StageConfig>> = {
  prod: { origin: "https://bloodwork.sh", analytics: true }
}

/**
 * The stage's config, its origin put in `process.env` (`VITE_BLOODWORK_ORIGIN`) before anything is built: bloodworkEnv
 * passes it to the Worker's Vite build, which inlines it, and the order workflow captures it into its pool's
 * environment. Yield it first in the stack.
 * `origin` is undefined under `alchemy dev`, where `siteOrigin` is the tunnel's origin when asked for
 * (`BLOODWORK_TUNNEL=true`), never a deployed stage's.
 */
export const bloodworkStage = Effect.gen(function* () {
  const stage = yield* Alchemy.Stage
  const listed = STAGES[stage]

  if (!listed && !(yield* Alchemy.ALCHEMY_DEV))
    return yield* Effect.die(new Error(`bloodwork's stage "${stage}" isn't in bindings.ts STAGES`))
  const devOrigin = !listed && (yield* flag("BLOODWORK_TUNNEL")) ? DEV_ORIGIN : undefined

  const siteOrigin = listed?.origin ?? devOrigin

  if (siteOrigin) process.env.VITE_BLOODWORK_ORIGIN = siteOrigin

  const mcpOrigin = devOrigin && DEV_MCP_ORIGIN

  if (mcpOrigin) process.env.VITE_BLOODWORK_MCP_ORIGIN = mcpOrigin

  return {
    origin: listed?.origin,
    siteOrigin,
    mcpOrigin,
    analytics: listed?.analytics ?? false
  }
})

/**
 * The appointment picker's map (src/maps.ts): a Protomaps basemap of the US as one PMTiles file, with its glyphs and
 * sprites, uploaded by `bun run maps`. Production's bucket, which every other deployed stage binds; its own (empty)
 * one under `alchemy dev`, where the picker draws its pins without tiles.
 */
const mapsBucket = Effect.gen(function* () {
  const own = (yield* Alchemy.ALCHEMY_DEV) || (yield* Alchemy.Stage) === "prod"

  return own
    ? yield* Cloudflare.R2.Bucket("BloodworkMaps", {})
    : yield* Cloudflare.R2.Bucket.ref("BloodworkMaps", { stack: "bloodwork", stage: "prod" })
})

/**
 * A workflow's deployment: yielding it deploys the workflow and its pool.
 *
 * SAFETY: Cluster.Workflow's inline form keeps the workflow's resource under PlatformDeclaration (its Workflow.ts),
 * which its type doesn't expose.
 */
const declaration = (workflow: typeof OrderWorkflowLive | typeof ProbeWorkflowLive) =>
  (workflow as unknown as Record<symbol, Effect.Effect<Cluster.ClusterWorkflow, never, Cluster.Providers>>)[
    Cluster.PlatformDeclaration
  ]!

/** Quotes, orders and their Junction ids (migrations/). */
const database = Cloudflare.D1.Database("BloodworkDb", { migrations: "./apps/bloodwork/migrations" })

/** Patient email (src/email.ts `SENDER`). Under `alchemy dev` sent mail is written to .alchemy/local/email/ instead. */
const SENDERS = ["hello@bloodwork.sh"]

/**
 * The Worker's bindings, by name:
 *
 * - `DB`: quotes and orders. `FEEDBACK`: submit_feedback's rows (packages/mcp-feedback), in the stack's own database.
 * - `JUNCTION_API_KEY`: Junction's lab API (src/junction.ts, its sandbox), the key from the deploying environment (the
 *   root .env's in dev, .env.sandbox's deployed). `JUNCTION_WEBHOOK_SECRET` signs Junction's webhooks
 *   (src/webhooks.ts): the whsec_ secret of the endpoint in Junction's dashboard (Webhooks → Endpoint,
 *   https://bloodwork.sh/webhooks/junction), from the deploying environment; a fixed test secret in dev, which the dev
 *   seams and e2es sign with.
 * - `SIGNING_SECRET` signs the consent and requisition links (src/token.ts); `EMAIL_HASH_SECRET` keys a patient's
 *   quotes by email (src/emailHash.ts): HMAC of the normalized email.
 * - `OPENAI_APPS_CHALLENGE`: OpenAI's domain-verification token for bloodwork's ChatGPT plugin submission, served at
 *   /.well-known/openai-apps-challenge (src/routes.ts); unset, that route is a 404.
 * - `EMAIL`, the patient email sender; `MAPS`, the picker's map (`mapsBucket`); `MEDIA`, the homepage's video and its
 *   poster (src/video.ts), uploaded by `bun run video`: each stage's own, empty under `alchemy dev`, where the player
 *   shows no poster and plays nothing.
 * - Stripe (src/stripe.ts): `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` (which the quote's page loads) and
 *   `STRIPE_WEBHOOK_SECRET` (the /webhooks/stripe endpoint's), from the environment's `BLOODWORK_STRIPE_*`: test mode
 *   everywhere, the "bloodwork dev" sandbox's in the root .env and the "bloodwork.sh sandbox" account's in
 *   .env.sandbox (deployed). `STRIPE_PROFILE_ID`, from `BLOODWORK_STRIPE_PROFILE_ID`, is the Stripe profile
 *   (`profile_…`, Dashboard → Profiles; `profile_test_…` for the test-mode account) that agents' platforms scope shared
 *   payment tokens to: set, MPP also takes a card by SPT (src/payment.ts); unset, it doesn't.
 * - Wallet payments (src/payment.ts, packages/payments): `WALLET`, the address MPP (Tempo's testnet) and x402 (Base
 *   Sepolia) pay, the "Bloodwork Testnet Recipient" (its keys are kept outside the repo); `COINBASE_API_KEY_ID` and
 *   `_SECRET`, x402's facilitator (packages/payments/cdp.ts), a Coinbase CDP API key from the environment (one key
 *   settles on Base and Base Sepolia alike; unset, x402 is closed and MPP alone is offered); `MPP_SECRET_KEY`, which
 *   binds MPP challenges to their terms.
 * - Analytics, only where Pirsch counts the stage (STAGES; always under `alchemy dev`, where its stand-in records
 *   everything instead): `VITE_PIRSCH_CODE`, the site's Pirsch identification code (public: it's in the page), which
 *   Vite inlines so the pages load pa.js (bloodwork-site's pirsch.ts); `PIRSCH_ACCESS_KEY`, Pirsch's write-only `pa_`
 *   access key for the Worker's server-side events (src/analytics.ts); and `PIRSCH_IDENTITY_SECRET`, which derives
 *   those events' synthetic visitors. Both from the deploying environment (unset, nothing is sent). In dev, the
 *   Worker's own Pirsch stand-in (src/pirschStandIn.ts, `PIRSCH_API_URL`) records every hit and event for the e2es;
 *   never Pirsch.
 * - `ORIGIN`: the site's origin, for the links in emails and tool results: the dev server under `alchemy dev` (its
 *   tunnel's origin with BLOODWORK_TUNNEL=true). `VITE_BLOODWORK_ORIGIN` and `VITE_BLOODWORK_MCP_ORIGIN`: the site
 *   build's origin (bloodwork-site's content.ts `ORIGIN` and `MCP_URL`), inlined by Vite; left out under a plain
 *   `alchemy dev`, where the site keeps production's for its canonical links, and the tunnel's with
 *   BLOODWORK_TUNNEL=true.
 * - `NODE_ENV`: "development" only under `alchemy dev`, which opens the dev seams (src/devRoutes.ts).
 */
export const bloodworkEnv = Effect.gen(function* () {
  const dev = yield* Alchemy.ALCHEMY_DEV
  const { siteOrigin, mcpOrigin, analytics } = yield* bloodworkStage
  const pirsch = dev || analytics
  const appsChallenge = yield* optional("BLOODWORK_OPENAI_APPS_CHALLENGE")
  const stripeProfileId = yield* optional("BLOODWORK_STRIPE_PROFILE_ID")
  const coinbaseKeyId = yield* optional("COINBASE_API_KEY_ID")
  const pirschCode = yield* optional("BLOODWORK_PIRSCH_CODE")
  const pirschAccessKey = yield* optional("BLOODWORK_PIRSCH_ACCESS_KEY")

  return {
    DB: yield* database,
    FEEDBACK: yield* feedbackDatabase,
    JUNCTION_API_KEY: Config.Redacted("JUNCTION_API_KEY"),
    JUNCTION_WEBHOOK_SECRET: dev
      ? Config.succeed(Redacted.make(DEV_JUNCTION_WEBHOOK_SECRET))
      : Config.Redacted("JUNCTION_WEBHOOK_SECRET"),
    SIGNING_SECRET: yield* Alchemy.makeRandom("BloodworkSigningSecret"),
    EMAIL_HASH_SECRET: yield* Alchemy.makeRandom("BloodworkEmailHashSecret"),
    ...(appsChallenge ? { OPENAI_APPS_CHALLENGE: appsChallenge } : {}),
    EMAIL: yield* Cloudflare.Email.SendEmail("BloodworkEmail", { allowedSenderAddresses: SENDERS }),
    MAPS: yield* mapsBucket,
    MEDIA: yield* Cloudflare.R2.Bucket("BloodworkMedia", {}),
    STRIPE_SECRET_KEY: Config.Redacted("BLOODWORK_STRIPE_SECRET_KEY"),
    STRIPE_PUBLISHABLE_KEY: Config.Redacted("BLOODWORK_STRIPE_PUBLISHABLE_KEY"),
    STRIPE_WEBHOOK_SECRET: Config.Redacted("BLOODWORK_STRIPE_WEBHOOK_SECRET"),
    ...(stripeProfileId ? { STRIPE_PROFILE_ID: stripeProfileId } : {}),
    WALLET: "0x7629d6E1Fc8659639DF2D8A3C037Fa4E6685a496",
    ...(coinbaseKeyId
      ? {
          COINBASE_API_KEY_ID: coinbaseKeyId,
          COINBASE_API_KEY_SECRET: Config.Redacted("COINBASE_API_KEY_SECRET")
        }
      : {}),
    MPP_SECRET_KEY: yield* Alchemy.makeRandom("BloodworkMppSecret"),
    ...(pirsch && pirschCode ? { VITE_PIRSCH_CODE: pirschCode } : {}),
    ...(pirsch && (dev || pirschAccessKey)
      ? { PIRSCH_ACCESS_KEY: dev ? "stand-in" : Config.Redacted("BLOODWORK_PIRSCH_ACCESS_KEY") }
      : {}),
    ...(dev ? { PIRSCH_API_URL: `http://localhost:${DEV_PORT}/stand-ins/pirsch/api/v1` } : {}),
    PIRSCH_IDENTITY_SECRET: yield* Alchemy.makeRandom("BloodworkPirschIdentity"),
    ORIGIN: siteOrigin ?? `http://localhost:${DEV_PORT}`,
    ...(siteOrigin ? { VITE_BLOODWORK_ORIGIN: siteOrigin } : {}),
    ...(mcpOrigin ? { VITE_BLOODWORK_MCP_ORIGIN: mcpOrigin } : {}),
    NODE_ENV: dev ? "development" : "production"
  }
})

/**
 * The workflows' gateway token: yielding their declarations deploys them and their pool Worker, whose gateway the
 * Bloodwork Worker starts, reads and signals runs through (over `bindOrderPool`'s service binding). Both share the
 * pool, so its one token.
 */
export const orderWorkflowEnv = Effect.gen(function* () {
  const orders = yield* declaration(OrderWorkflowLive)
  yield* declaration(ProbeWorkflowLive)

  return { ORDERS_TOKEN: orders.token.pipe(Output.map((token) => token ?? Redacted.make(""))) }
})

/**
 * A service binding `ORDERS_POOL` from `worker` to the pool Worker, which the client calls the gateway through: a
 * Worker can't fetch another Worker's workers.dev URL in the same account. The package binds it this way only for
 * callers on alchemy's Effect runtime; deploying the pool records its Worker's name in this registry (its
 * internal/Gateway.ts `routeType`), keyed by the workflow's resource id.
 *
 * The pool Worker gets the order steps' bindings too (src/orderSteps.ts): the database and the email sender. The
 * package gives a hosted class only its captured environment strings, so they're bound onto the pool's Worker
 * resource (`OrdersPool`, the pool id + "Pool") directly. Yield after `orderWorkflowEnv`.
 */
export const bindOrderPool = (worker: Cloudflare.Worker) =>
  Effect.gen(function* () {
    // SAFETY: the registry is the package's own global Map of resource id → the pool Worker's name (an Output).
    const routed = (globalThis as Record<symbol, Map<string, Cloudflare.Worker["workerName"]> | undefined>)[
      Symbol.for("alchemy/Cluster/RoutedTypes")
    ]

    const service = routed?.get(`${OrderWorkflowLive.LogicalId}Workflow`)

    if (service === undefined) return yield* Effect.die(new Error("The order workflow's pool isn't deployed"))
    yield* worker.bind`ORDERS_POOL`({ bindings: [{ type: "service", name: "ORDERS_POOL", service }] })

    const pool = Object.values((yield* Stack).resources).find((resource) => resource.LogicalId === "OrdersPool")

    if (pool === undefined) return yield* Effect.die(new Error("The order pool's Worker isn't declared"))
    // SAFETY: the pool Layer declares `OrdersPool` with Cloudflare.Worker (its PoolWorker.ts).
    const poolWorker = pool as Cloudflare.Worker
    const db = yield* database
    yield* poolWorker.bind`DB`({ bindings: [{ type: "d1", name: "DB", databaseId: db.databaseId }] })
    yield* poolWorker.bind`EMAIL`({
      bindings: [{ type: "send_email", name: "EMAIL", allowedSenderAddresses: SENDERS }]
    })
  })

export type BloodworkEnv = Cloudflare.InferEnv<typeof bloodworkEnv> & Cloudflare.InferEnv<typeof orderWorkflowEnv>
