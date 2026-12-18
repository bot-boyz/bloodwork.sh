// The Worker's bindings, as bindings.ts declares them: a binding removed there stops compiling here.
import type { AgentSandboxEnv } from "../bindings.ts"

declare global {
  namespace Cloudflare {
    interface Env extends AgentSandboxEnv {}
  }
}
