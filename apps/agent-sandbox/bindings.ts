// The agent sandbox Worker's bindings, which alchemy.run.ts gives it; src/env.ts types the Worker's `env` from them.
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect } from "effect"
import type { AgentSandbox } from "./src/index.ts"

// The image each sandbox starts (Dockerfile): the Durable Object picks it and the instance size when it starts one.
const AgentImage = Cloudflare.Container("AgentImage", {
  schedulingPolicy: "durable_object",
  context: "./apps/agent-sandbox"
})

/**
 * `SANDBOX`: one sandbox (a Durable Object and its container) per name the caller picks. `TOKEN`: the bearer token
 * every request must carry (src/index.ts); e2e/bloodwork-agents.ts reads it from alchemy state.
 */
export const agentSandboxEnv = Effect.gen(function* () {
  return {
    SANDBOX: Cloudflare.DurableObject<AgentSandbox>("AgentSandbox", { containers: [AgentImage] }),
    TOKEN: yield* Alchemy.makeRandom("AgentSandboxToken")
  }
})

export type AgentSandboxEnv = Cloudflare.InferEnv<typeof agentSandboxEnv>
