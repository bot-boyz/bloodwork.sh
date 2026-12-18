// Runs one host recipe as headless Claude Code (`claude -p`): the recipe's prompt, one MCP server attached (the host's
// browser or desktop driver), only that server's tools allowed, and a turn budget. It keeps the stream-json transcript
// and returns the final reply with the `RESULT: {…}` line every recipe ends on, parsed. The driver only acts as the
// person; whether bloodwork worked is the suite's call, from the dev stack's MCP trace.
import { spawn } from "node:child_process"
import { createWriteStream } from "node:fs"
import { writeFile } from "node:fs/promises"
import { Option, Schema } from "effect"

interface Server {
  readonly command: string
  readonly args: ReadonlyArray<string>
}

/** A stream-json line's fields the loop reads. */
const StreamLine = Schema.fromJsonString(
  Schema.Struct({
    type: Schema.optional(Schema.String),
    result: Schema.optional(Schema.String),
    num_turns: Schema.optional(Schema.Finite),
    total_cost_usd: Schema.optional(Schema.Finite)
  })
)

const ResultLine = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))

/** The reply's last `RESULT: {…}` line, every value as a string. */
const resultLine = (reply: string): Readonly<Record<string, string>> => {
  const line = reply.split("\n").findLast((l) => l.trim().startsWith("RESULT:"))
  const parsed = Option.getOrUndefined(Schema.decodeUnknownOption(ResultLine)(line?.trim().slice("RESULT:".length)))

  return Object.fromEntries(Object.entries(parsed ?? {}).map(([key, value]) => [key, String(value)]))
}

/** Runs `prompt` with `server` as `mcp__<name>__*`, writing `<transcript>.jsonl` as it streams (`tail -f` follows it). */
export const drive = async (options: {
  readonly name: string
  readonly server: Server
  readonly prompt: string
  readonly transcript: string
}) => {
  const args = [
    "-p",
    options.prompt,
    "--mcp-config",
    JSON.stringify({ mcpServers: { [options.name]: options.server } }),
    "--allowedTools",
    `mcp__${options.name}__*`,
    "--max-turns",
    "120",
    "--output-format",
    "stream-json",
    "--verbose"
  ]

  const child = spawn("claude", args, { stdio: ["ignore", "pipe", "pipe"] })
  const file = createWriteStream(`${options.transcript}.jsonl`)
  let out = ""
  let err = ""

  child.stdout.on("data", (chunk: Buffer) => {
    out += chunk
    file.write(chunk)
  })

  child.stderr.on("data", (chunk: Buffer) => (err += chunk))
  await new Promise((done) => child.on("exit", done))
  file.end()

  if (err.trim()) await writeFile(`${options.transcript}.stderr.txt`, err)

  const lines = out.split("\n").flatMap((line) => Option.toArray(Schema.decodeUnknownOption(StreamLine)(line)))
  const final = lines.findLast((line) => line.type === "result")
  const reply = final?.result ?? ""

  return { reply, result: resultLine(reply), turns: final?.num_turns, costUsd: final?.total_cost_usd }
}
