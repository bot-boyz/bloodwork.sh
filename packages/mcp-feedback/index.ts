// submit_feedback, on the MCP server: an agent tells us what failed, confused it or was missing. Each row goes to the
// `feedback` table (migrations/, the stack's `Feedback` database), for whatever later reads it and proposes changes.
// Nothing goes back to the user.
import { Context, Effect, Option, Schema } from "effect"
import { McpSchema, McpServer } from "effect/ai"
import type { SqlClient } from "effect/sql"

/** Which server a row came through. */
export type FeedbackServer = "bloodwork"

export const FEEDBACK_KINDS = ["bug", "missing", "confusing", "idea", "praise"] as const

export const FeedbackParams = Schema.Struct({
  message: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4000)).annotate({
    description:
      "What happened, as you'd tell the developer: the tool, what you passed, what came back and what you expected."
  }),
  kind: Schema.optionalKey(Schema.Literals(FEEDBACK_KINDS)).annotate({
    description:
      "bug (a tool failed or answered wrongly), missing (something you needed that no tool does), confusing (a " +
      "description or result you misread), idea, or praise."
  }),
  tool: Schema.optionalKey(
    Schema.String.check(Schema.isMaxLength(64)).annotate({ description: "The tool it's about, if one." })
  )
})

export const FEEDBACK_TOOL = {
  name: "submit_feedback",
  title: "Send feedback",
  description:
    "Sends feedback about this server to the people who build it: a tool that failed or answered wrongly, a " +
    "description or result that misled you, something you needed that no tool does, or what worked well. It's read " +
    "by the developers to improve the tools; nothing is sent to the user and nothing else changes. Leave out " +
    "personal details (names, contact details, addresses, health information) and secrets."
} as const

/** Additive (one row), nothing outside our own store. */
export const FEEDBACK_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false
} as const

const CLIENT_INFO = "io.modelcontextprotocol/clientInfo"

const ClientInfo = Schema.Struct({ name: Schema.String, version: Schema.optionalKey(Schema.String) })

/** The calling client's clientInfo: the request's own, else its 2026-07-28 request metadata. */
const clientOf = (context: McpSchema.McpRequestContext["Service"] | undefined) =>
  context?.clientInfo ??
  Option.getOrUndefined(Schema.decodeUnknownOption(ClientInfo)(context?.requestMetadata?.[CLIENT_INFO]))

/** Stores one row; answers its id. */
export const recordFeedback = Effect.fn("mcp-feedback.recordFeedback")(function* (
  sql: SqlClient.SqlClient,
  server: FeedbackServer,
  args: typeof FeedbackParams.Type,
  context?: McpSchema.McpRequestContext["Service"]
) {
  const id = `fb_${[...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("")}`
  const client = clientOf(context)

  yield* sql`INSERT INTO feedback (id, created_at, server, kind, tool, message, client_name, client_version) VALUES (${id}, ${new Date().toISOString()}, ${server}, ${args.kind ?? null}, ${args.tool ?? null}, ${args.message}, ${client?.name ?? null}, ${client?.version ?? null})`

  return id
})

/** What the tool answers. */
export const feedbackReceipt = (id: string) => ({ id, received: true })

/** Registers submit_feedback on a server whose tools are plain `addTool` handlers; rows go to `sql`'s `feedback`. */
export const addFeedbackTool = (server: FeedbackServer, sql: SqlClient.SqlClient) =>
  Effect.gen(function* () {
    const mcp = yield* McpServer.McpServer
    const document = Schema.toJsonSchemaDocument(FeedbackParams)

    yield* mcp.addTool({
      tool: new McpSchema.Tool({
        ...FEEDBACK_TOOL,
        inputSchema: Schema.decodeUnknownSync(McpSchema.ToolJson)(document.schema),
        annotations: FEEDBACK_ANNOTATIONS
      }),
      annotations: Context.empty(),
      handle: (payload) =>
        Effect.gen(function* () {
          const args = yield* Schema.decodeUnknownEffect(FeedbackParams)(payload ?? {}).pipe(
            Effect.mapError((error) => new McpSchema.InvalidParams({ message: error.message }))
          )

          const context = Option.getOrUndefined(yield* Effect.serviceOption(McpSchema.McpRequestContext))

          const id = yield* recordFeedback(sql, server, args, context).pipe(
            Effect.tapError((error) => Effect.logError("submit_feedback failed", error)),
            Effect.mapError(() => new McpSchema.InternalError({ message: "Feedback couldn't be saved; try again." }))
          )

          const receipt = feedbackReceipt(id)

          return new McpSchema.CallToolResult({
            content: [{ type: "text", text: JSON.stringify(receipt) }],
            structuredContent: receipt
          })
        })
    })
  })
