// bloodwork.sh: agent-ordered cash-pay blood tests through Junction's lab API. One Worker: the site (apps/bloodwork-site,
// a TanStack Start app) on bloodwork.sh and the agent MCP at the root of mcp.bloodwork.sh (src/index.ts routes by host),
// with a D1 database, and the Effect Cluster pool (its own Worker, on Durable Objects) every order's durable workflow
// runs in (src/orderWorkflowLive.ts).

import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Cluster from "@alchemy.run/effect-cluster"
import * as Alchemy from "alchemy"
import { WORKER_FIRST } from "bloodwork-site/pages"
import { Config, Effect, Layer } from "effect"
import { COMPATIBILITY_DATE } from "../../stacks.ts"
import { bindOrderPool, bloodworkEnv, bloodworkStage, DEV_PORT, orderWorkflowEnv } from "./bindings.ts"

/**
 * The Worker, on the stage's `host`: a Vite build of the site (apps/bloodwork-site, a TanStack Start app, with its
 * prerendered pages and agent files as assets) whose entry is src/index.ts, which wraps Start's handler. alchemy builds
 * it with its Cloudflare Vite plugin, and serves it through Vite under `alchemy dev`.
 *
 * - `assets.runWorkerFirst`: the script runs before the assets only where it must (bloodwork-site's pages.ts
 *   WORKER_FIRST: the MCP host's root, the pages' negotiation); every other path is the asset when there is one.
 * - `domain`: the site on the stage's host and the MCP server on `mcp.` it (bloodwork.sh and mcp.bloodwork.sh in
 *   production).
 * - `crons`: webhook redelivery every 5 minutes, retention hourly (`scheduled` in src/index.ts). Under `alchemy dev`,
 *   /cdn-cgi/handler/scheduled?time=<ms> runs them at any time.
 */
const bloodworkWorker = (host: string) =>
  Effect.gen(function* () {
    return yield* Cloudflare.Website.Vite("Bloodwork", {
      rootDir: "apps/bloodwork-site",
      main: "../bloodwork/src/index.ts",
      assets: { runWorkerFirst: [...WORKER_FIRST] },
      env: { ...(yield* bloodworkEnv), ...(yield* orderWorkflowEnv) },
      compatibility: { date: COMPATIBILITY_DATE },
      observability: { enabled: true, logs: { enabled: true, invocationLogs: true }, traces: { enabled: true } },
      domain: { name: host, aliases: [`mcp.${host}`] },
      crons: ["*/5 * * * *", "7 * * * *"],
      workersDev: false,
      dev: { port: DEV_PORT, strictPort: true }
    })
  })

/** Junction's SendGrid domain authentication for bloodwork.sh: its link-branding CNAME and two DKIM keys. */
const SENDGRID_RECORDS = [
  ["SendGridLinks", "em420.bloodwork.sh", "u22736301.wl052.sendgrid.net"],
  ["SendGridDkim1", "jun._domainkey.bloodwork.sh", "jun.domainkey.u22736301.wl052.sendgrid.net"],
  ["SendGridDkim2", "jun2._domainkey.bloodwork.sh", "jun2.domainkey.u22736301.wl052.sendgrid.net"]
] as const

/**
 * Junction sends its emails (consent links, results) from bloodwork.sh through SendGrid (`SENDGRID_RECORDS`). DNS
 * only, never proxied.
 */
const sendGrid = Effect.forEach(
  SENDGRID_RECORDS,
  ([id, name, content]) =>
    Cloudflare.DNS.Records(id, { zone: "bloodwork.sh", type: "CNAME", names: [name], content, proxied: false }),
  { discard: true }
)

/** bloodwork.sh's zone. */
const ZONE_ID = "e8d6ce409addc73dbb723f7bfcf9eb44"

/**
 * The Official MCP Registry's proof that we own the `sh.bloodwork/*` namespace (server.json's name): the public half of
 * an Ed25519 key on the apex; `mcp-publisher login dns` signs with the private half (kept outside the repo).
 */
const mcpRegistryProof = Cloudflare.DNS.Record("McpRegistryAuth", {
  zoneId: ZONE_ID,
  name: "bloodwork.sh",
  type: "TXT",
  content: '"v=MCPv1; k=ed25519; p=3RqQCRdWCAp7KedIoxOgZ2Qylh/s+JP5rzh9qbpk5hY="'
})

/** The addresses that forward to staff: their rule's id and local part. */
const STAFF_ADDRESSES = [
  ["BloodworkLegalMail", "legal"],
  ["BloodworkSupportMail", "support"],
  ["BloodworkHelloMail", "hello"]
] as const

/**
 * legal@bloodwork.sh (the terms' and privacy policy's contact), support@bloodwork.sh and hello@bloodwork.sh (every
 * patient email's sender, so a reply lands here) forward to the first of STAFF_EMAILS, a verified destination
 * (Cloudflare mails it a link to click once; one already verified on the account needs none). Email Routing must be
 * enabled on the zone first (`cf email-routing enable -z bloodwork.sh`).
 */
const staffMail = Effect.gen(function* () {
  const staff = (yield* Config.String("STAFF_EMAILS").pipe(Config.withDefault(""))).split(",")[0]?.trim()

  if (!staff)
    return yield* Effect.die(
      new Error("STAFF_EMAILS is unset: legal@, support@ and hello@bloodwork.sh have nowhere to forward")
    )

  const inbox = yield* Cloudflare.Email.Address("BloodworkLegalInbox", { email: staff })

  for (const [id, local] of STAFF_ADDRESSES) {
    yield* Cloudflare.Email.Rule(id, {
      zone: "bloodwork.sh",
      name: `${local}@ to staff`,
      matchers: [{ type: "literal", field: "to", value: `${local}@bloodwork.sh` }],
      actions: [{ type: "forward", value: [inbox.email] }]
    })
  }
})

/**
 * The stack: the stage's mode and origin first (bindings.ts STAGES), before anything reads them; the Worker and its
 * order pool; and production's alone, since the names are the zone's, SendGrid's records, the MCP Registry's proof and
 * the staff addresses.
 */
export default Alchemy.Stack(
  "bloodwork",
  { providers: Layer.mergeAll(Cloudflare.providers(), Cluster.providers()), state: Cloudflare.state() },
  Effect.gen(function* () {
    const { origin } = yield* bloodworkStage
    const bloodwork = yield* bloodworkWorker(new URL(origin ?? "https://bloodwork.sh").host)

    yield* bindOrderPool(bloodwork)

    if ((yield* Alchemy.Stage) === "prod") {
      yield* sendGrid
      yield* mcpRegistryProof
      yield* staffMail
    }

    return { bloodwork: bloodwork.url }
  })
)
