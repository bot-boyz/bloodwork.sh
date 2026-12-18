// Cloudflare Sandboxes for e2e/bloodwork-agents.ts: a Worker whose bearer-gated API creates a sandbox (a Durable Object
// and its container, Dockerfile), runs commands in it, reads and writes its files, and destroys it. Deployed by hand
// (`bun run deploy:agent-sandbox`) when the suite runs; idle containers sleep.

import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect } from "effect"
import { COMPATIBILITY_DATE } from "../../stacks.ts"
import { agentSandboxEnv } from "./bindings.ts"

/** The API Worker; @cloudflare/sandbox's Files needs nodejs_compat. */
export default Alchemy.Stack(
  "agent-sandbox",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const worker = yield* Cloudflare.Worker("AgentSandboxApi", {
      main: "./apps/agent-sandbox/src/index.ts",
      env: yield* agentSandboxEnv,
      compatibility: { date: COMPATIBILITY_DATE, flags: ["nodejs_compat"] },
      observability: { enabled: true, logs: { enabled: true, invocationLogs: true } },
      workersDev: true
    })

    return { url: worker.url }
  })
)
