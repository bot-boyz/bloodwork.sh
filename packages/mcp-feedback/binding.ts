// The `FEEDBACK` binding the MCP Worker declares in its bindings.ts: the stack's own `Feedback` database.
import * as Cloudflare from "@alchemy.run/cloudflare"
import { Effect } from "effect"

export const FEEDBACK_MIGRATIONS = "./packages/mcp-feedback/migrations"

export const feedbackDatabase = Effect.gen(function* () {
  return yield* Cloudflare.D1.Database("Feedback", { migrations: FEEDBACK_MIGRATIONS })
})
