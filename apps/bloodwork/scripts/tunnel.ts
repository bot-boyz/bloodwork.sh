// Runs the named tunnel's connector (tunnel.run.ts) on this machine, so dev.bloodwork.sh and mcp-dev.bloodwork.sh reach
// `bun run dev:tunnel` on :8710. The tunnel's token comes from the bloodwork-tunnel stack's alchemy state
// (read, never printed) and reaches cloudflared as TUNNEL_TOKEN, not on its command line.
import { spawn, spawnSync } from "node:child_process"
import { Option, Schema } from "effect"

const read = spawnSync(
  "bun",
  [
    "--bun",
    "alchemy",
    "state",
    "read",
    "bloodwork-tunnel/prod",
    "--recursive",
    "-c",
    "apps/bloodwork/tunnel.run.ts",
    "--no-input"
  ],
  { encoding: "utf8", cwd: new URL("../../..", import.meta.url).pathname }
)

if (read.status !== 0)
  throw new Error(`couldn't read the tunnel's state (bun run deploy:tunnel first):\n${read.stderr}`)

// A connector token is base64 JSON with the account (a), tunnel (t) and secret (s); the state holds it as one string.
const ConnectorToken = Schema.fromJsonString(Schema.Struct({ a: Schema.String, t: Schema.String, s: Schema.String }))

const isToken = (value: string) => {
  try {
    return Option.isSome(Schema.decodeOption(ConnectorToken)(atob(value)))
  } catch {
    return false
  }
}

const token = [...read.stdout.matchAll(/"([A-Za-z0-9+/]{80,}={0,2})"/g)].map((match) => match[1]!).find(isToken)

if (!token) throw new Error("no connector token in the bloodwork-tunnel stack's state")

const connector = spawn("cloudflared", ["tunnel", "--no-autoupdate", "run"], {
  stdio: "inherit",
  env: { ...process.env, TUNNEL_TOKEN: token }
})

connector.on("exit", (code) => process.exit(code ?? 1))

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => connector.kill(signal))
