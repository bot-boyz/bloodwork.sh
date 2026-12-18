// Real coding agents following bloodwork.sh's setup prompt (`SETUP_PROMPT` in apps/bloodwork-site/src/content.ts),
// by hand only: it spends model tokens, so it isn't in `bun run e2e`. Claude Code (`claude -p`) and Codex CLI
// (`codex exec`) run in parallel, each in its own isolated home (never the real ~/.claude, ~/.codex or ~/.agents):
//   phase 1: the setup prompt, with shell and web fetch allowed → an MCP server for the bloodwork URL is in the agent's
//            config and the reply says to restart;
//   phase 2: a fresh session in the same home asks for ApoB prices and slots near 94103 → it called the MCP's
//            search_tests and showed slot times (search_tests' draws, or find_slots), and never quote, order or handoff.
// Writes .e2e/<timestamp>/bloodwork-agents/ (summary.md, each run's transcript and stderr, the MCP config it found).
//
//   ANTHROPIC_API_KEY=… OPENAI_API_KEY=… bun e2e/bloodwork-agents.ts [--runner cloudflare|local] [--only claude|codex]
//
// Pass only the two model keys (they're in .env.prod), never `--env-file=.env.prod`: the stack this starts inherits the
// environment, and would run on production's Junction and Stripe keys instead of .env's sandbox ones.
//
// Runners: every command, file read and file write goes through a `Runner`, and the checks read only what it returns.
// - cloudflare (default): each agent in its own Cloudflare Sandbox (apps/agent-sandbox, deployed with
//   `bun run deploy:agent-sandbox`), both phases in that one container. The API's URL and bearer token come from
//   AGENT_SANDBOX_URL/AGENT_SANDBOX_TOKEN, else from the stack's alchemy state. The agents authenticate with
//   ANTHROPIC_API_KEY (claude) and OPENAI_API_KEY (codex) from the environment, passed per command, never written down.
// - local (debugging): a temp home on this machine, in the OS temp dir (outside this repo, whose CLAUDE.md Claude Code
//   would read from any directory below it). Claude Code also takes CLAUDE_CODE_OAUTH_TOKEN, else the signed-in Claude
//   Code's access token from the macOS keychain (not its refresh token, so nothing is rotated); a ChatGPT login in
//   ~/.codex isn't copied, since refreshing it elsewhere would spend the real login's single-use refresh token.
// An agent without a key has its checks skipped with the reason.
//
// The MCP is the LOCAL bloodwork stack, never production: `bun run dev` (started if it isn't up, and then
// stopped), reached through a Cloudflare quick tunnel (`cloudflared`, stopped at the end) and a local proxy that sends
// the stack's MCP host. The prompt is the site's, pointing at the tunnel's llms.txt: the stack's, with its MCP URL
// replaced by the tunnel's for this run.
import { type ChildProcess, spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { LLMS_URL, MCP_URL, SETUP_PROMPT } from "../apps/bloodwork-site/src/content"
import { BROWSE_ASK } from "./hosts/recipes.ts"
import { spawnOwned } from "./owned.ts"

const { values: args } = parseArgs({
  options: { only: { type: "string" }, runner: { type: "string" } }
})

const OUT = resolve(`.e2e/${new Date().toISOString().replace(/[:.]/g, "-")}/bloodwork-agents`)

const RUNNER = args.runner ?? "cloudflare"

const ASK = BROWSE_ASK

const RUN_TIMEOUT = 10 * 60_000

// ── runners ───────────────────────────────────────────────────────────────────

type Ran = { code: number | null; stdout: string; stderr: string; timedOut: boolean }

type RunOptions = { cwd: string; env: Record<string, string> }

interface Runner {
  readonly kind: "local" | "cloudflare"
  readonly home: string
  // What every command gets besides the agent's own variables: PATH and the like, nothing of this session's.
  readonly env: Record<string, string>
  run(argv: Array<string>, options: RunOptions): Promise<Ran>
  read(path: string): Promise<string | undefined>
  write(path: string, content: string): Promise<void>
  close(): Promise<void>
}

// A temp home on this machine, kept for a look afterwards. It gets the real ~/.tool-versions so asdf's node and npx
// resolve with HOME moved (it holds versions, no agent config), and PATH ends with the ChatGPT app's bundled codex for
// when there's no other.
const localRunner = async (name: string): Promise<Runner> => {
  const home = await mkdtemp(join(tmpdir(), `bloodwork-agents-${name}-`))

  const write = async (path: string, content: string) => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }

  const toolVersions = await readFile(join(homedir(), ".tool-versions"), "utf8").catch(() => undefined)

  if (toolVersions) await write(join(home, ".tool-versions"), toolVersions)

  const asdf = process.env.ASDF_DATA_DIR ?? join(homedir(), ".asdf")

  return {
    kind: "local",
    home,
    env: {
      PATH: `${process.env.PATH ?? "/usr/bin:/bin"}:/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin`,
      LANG: process.env.LANG ?? "en_US.UTF-8",
      TERM: "dumb",
      ...(existsSync(asdf) ? { ASDF_DATA_DIR: asdf } : {})
    },
    run: ([command = "", ...argv], { cwd, env }) =>
      new Promise((done) => {
        const child = spawn(command, argv, { cwd, env, stdio: ["ignore", "pipe", "pipe"] })
        let stdout = ""
        let stderr = ""
        let timedOut = false

        const timer = setTimeout(() => {
          timedOut = true
          child.kill("SIGTERM")
        }, RUN_TIMEOUT)

        child.stdout.on("data", (chunk) => {
          stdout += chunk
        })
        child.stderr.on("data", (chunk) => {
          stderr += chunk
        })
        child.on("close", (code) => {
          clearTimeout(timer)
          done({ code, stdout, stderr, timedOut })
        })
        child.on("error", (error) => {
          clearTimeout(timer)
          done({ code: null, stdout, stderr: `${stderr}${error.message}`, timedOut })
        })
      }),
    read: (path) => readFile(path, "utf8").catch(() => undefined),
    write,
    close: async () => {}
  }
}

// The agent-sandbox API's URL and token: from the environment, else from the stack's alchemy state (read, never
// printed: the CLI's output stays in this process).
const sandboxApi = () => {
  if (process.env.AGENT_SANDBOX_URL && process.env.AGENT_SANDBOX_TOKEN)
    return { url: process.env.AGENT_SANDBOX_URL, token: process.env.AGENT_SANDBOX_TOKEN }

  const read = spawnSync(
    "bun",
    [
      "--bun",
      "alchemy",
      "state",
      "read",
      "agent-sandbox/prod",
      "--recursive",
      "-c",
      "apps/agent-sandbox/alchemy.run.ts",
      "--no-input"
    ],
    { encoding: "utf8" }
  )

  if (read.status !== 0) return undefined

  const strings: Array<{ path: string; value: string }> = []

  const walk = (value: unknown, path: string) => {
    if (typeof value === "string") strings.push({ path, value })
    else if (value && typeof value === "object")
      for (const [key, inner] of Object.entries(value)) walk(inner, `${path}/${key}`)
  }

  try {
    walk(JSON.parse(read.stdout), "")
  } catch {
    return undefined
  }

  const url = strings.find(({ value }) => /^https:\/\/[^/]*agentsandboxapi[^/]*\.workers\.dev\/?$/i.test(value))?.value
  const token = strings.find(({ path, value }) => path.includes("AgentSandboxToken") && /^[0-9a-f]{64}$/.test(value))

  return url && token ? { url: url.replace(/\/$/, ""), token: token.value } : undefined
}

const shell = (value: string) => `'${value.replace(/'/g, "'\\''")}'`

const cloudflareRunner = async (name: string, api: { url: string; token: string }): Promise<Runner> => {
  const sandbox = `${api.url}/sandboxes/bloodwork-agents-${name}-${Date.now()}`

  const call = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${sandbox}${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${api.token}` }
    })

    if (!response.ok && response.status !== 404)
      throw new Error(`agent sandbox ${init.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`)

    return response
  }

  const run = async (argv: Array<string>, { cwd, env }: RunOptions): Promise<Ran> => {
    const { id }: { id: string } = await (
      await call("/exec", { method: "POST", body: JSON.stringify({ argv, cwd, env, timeoutMs: RUN_TIMEOUT }) })
    ).json()

    for (;;) {
      await Bun.sleep(5000)
      const poll: { done: boolean } & Partial<Ran & { exitCode: number }> = await (await call(`/exec/${id}`)).json()

      if (poll.done)
        return {
          code: poll.exitCode ?? null,
          stdout: poll.stdout ?? "",
          stderr: poll.stderr ?? "",
          timedOut: poll.timedOut ?? false
        }
    }
  }

  const home = "/workspace/home"
  const env = { PATH: "/usr/local/bin:/usr/bin:/bin", LANG: "C.UTF-8", TERM: "dumb" }
  await call("", { method: "POST" })
  await run(["mkdir", "-p", home], { cwd: "/", env })

  return {
    kind: "cloudflare",
    home,
    env,
    run,
    read: async (path) => {
      const response = await call(`/file?path=${encodeURIComponent(path)}`)

      return response.status === 404 ? undefined : response.text()
    },
    write: async (path, content) => {
      await run(["sh", "-c", `mkdir -p ${shell(dirname(path))}`], { cwd: "/", env })
      await call(`/file?path=${encodeURIComponent(path)}`, { method: "PUT", body: content })
    },
    close: async () => {
      await call("", { method: "DELETE" })
    }
  }
}

// ── checks ────────────────────────────────────────────────────────────────────

type Status = "pass" | "fail" | "skip"

const results: Array<{ agent: string; name: string; status: Status; detail: string; files: Array<string> }> = []

const expect = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

const check = async (agent: string, name: string, run: (files: Array<string>) => Promise<string | undefined>) => {
  const files: Array<string> = []

  try {
    results.push({ agent, name, status: "pass", detail: (await run(files)) ?? "", files })
    console.log(`✓ ${agent}: ${name}`)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    results.push({ agent, name, status: "fail", detail, files })
    console.log(`✗ ${agent}: ${name} — ${detail}`)
  }
}

const skipAll = (agent: string, names: Array<string>, reason: string) => {
  for (const name of names) results.push({ agent, name, status: "skip", detail: reason, files: [] })

  console.log(`- ${agent}: skipped — ${reason}`)
}

// ── transcripts ───────────────────────────────────────────────────────────────

type Event = Record<string, unknown>

const events = (jsonl: string): Array<Event> =>
  jsonl.split("\n").flatMap((line) => {
    try {
      const value: unknown = JSON.parse(line)

      return value && typeof value === "object" && !Array.isArray(value)
        ? [Object.fromEntries(Object.entries(value))]
        : []
    } catch {
      return []
    }
  })

const record = (value: unknown): Event =>
  value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {}

const list = (value: unknown): Array<unknown> => (Array.isArray(value) ? value : [])

const text = (value: unknown) => (typeof value === "string" ? value : "")

// What one run did, read from its transcript the same way for both agents.
type Transcript = {
  tools: Array<string> // every tool the agent called, MCP tools as `mcp:<server>:<tool>`
  commands: Array<string> // shell commands
  reply: string // its last message
}

// Claude Code's stream-json: assistant messages carry tool_use blocks; the final `result` event the reply.
const claudeTranscript = (jsonl: string): Transcript => {
  const out: Transcript = { tools: [], commands: [], reply: "" }

  for (const event of events(jsonl)) {
    if (event.type === "result") out.reply = text(event.result)

    if (event.type !== "assistant") continue

    for (const block of list(record(event.message).content).map(record)) {
      if (block.type !== "tool_use") continue

      const name = text(block.name)
      const input = record(block.input)
      const mcp = name.match(/^mcp__(.+?)__(.+)$/)
      out.tools.push(mcp ? `mcp:${mcp[1]}:${mcp[2]}` : name)

      if (name === "Bash") out.commands.push(text(input.command))
    }
  }

  return out
}

// Codex's --json: item.started/item.completed events with command_execution, mcp_tool_call, web_search and
// agent_message items.
const codexTranscript = (jsonl: string): Transcript => {
  const out: Transcript = { tools: [], commands: [], reply: "" }

  for (const event of events(jsonl)) {
    if (event.type !== "item.completed") continue

    const item = record(event.item)

    if (item.type === "agent_message") out.reply = text(item.text)
    else if (item.type === "command_execution") {
      out.tools.push("shell")
      out.commands.push(text(item.command))
    } else if (item.type === "mcp_tool_call") out.tools.push(`mcp:${text(item.server)}:${text(item.tool)}`)
    else out.tools.push(text(item.type))
  }

  return out
}

// ── agents ────────────────────────────────────────────────────────────────────

type Auth = { env: Record<string, string> } | { skip: string }

type Context = { kind: Runner["kind"]; home: string; servers: Array<string> }

type Agent = {
  name: string
  command: string
  auth: (kind: Runner["kind"]) => Auth
  env: (home: string) => Record<string, string>
  configFiles: (home: string) => Array<string>
  argv: (phase: 1 | 2, prompt: string, context: Context) => Array<string>
  transcript: (jsonl: string) => Transcript
}

const work = (home: string) => join(home, "work")

// Both phases must finish before a keychain token expires; the isolated home has no refresh token to renew it.
const TOKEN_MARGIN_MS = 40 * 60_000

const keychainToken = (): string | undefined => {
  if (process.platform !== "darwin") return undefined

  const found = spawnSync("security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], {
    encoding: "utf8"
  })

  if (found.status !== 0) return undefined

  try {
    const oauth = record(record(JSON.parse(found.stdout)).claudeAiOauth)
    const expiresAt = typeof oauth.expiresAt === "number" ? oauth.expiresAt : 0

    return expiresAt - Date.now() > TOKEN_MARGIN_MS ? text(oauth.accessToken) || undefined : undefined
  } catch {
    return undefined
  }
}

// A JSON config's server (Claude Code): each `"<name>": { … "url": "…host…" … }`.
const JSON_SERVER = /"([^"]+)"\s*:\s*\{[^{}]*"url"\s*:\s*"([^"]+)"/g

// A TOML config's server (Codex): `[mcp_servers.<name>]` followed by `url = "…host…"`.
const TOML_SERVER = /\[mcp_servers\.("?)([^\]"]+)\1\]([^[]*)/g

// The server names an agent registered for the bloodwork URL (whichever it ended up being), from its config.
const serverNames = (config: string, url: string) => {
  const names = new Set<string>()
  const host = new URL(url).host

  for (const match of config.matchAll(JSON_SERVER)) if (match[2]?.includes(host)) names.add(match[1] ?? "")

  for (const match of config.matchAll(TOML_SERVER)) if (match[3]?.includes(host)) names.add(match[2] ?? "")

  names.delete("")

  return [...names]
}

// The config's entries for the bloodwork URL: JSON objects whose `url` names its host, or TOML `[mcp_servers.*]`
// tables. Only these are kept as artifacts, never the rest (Claude Code's .claude.json holds account details).
const mcpEntries = (config: string, url: string) => {
  const host = new URL(url).host
  const json = [...config.matchAll(/"[^"]+"\s*:\s*\{[^{}]*"url"\s*:\s*"[^"]+"[^{}]*\}/g)].map((m) => m[0])
  const toml = [...config.matchAll(/\[mcp_servers\.[^\]]+\][^[]*/g)].map((m) => m[0].trim())

  return [...json, ...toml].filter((entry) => entry.includes(host))
}

// Claude Code's phase 2 bars these: a request to quote or order is still in the transcript (and fails the check); it
// just isn't carried out.
const buyingTools = (server: string) => ["quote", "order", "handoff"].map((tool) => `mcp__${server}__${tool}`)

// In a Cloudflare Sandbox the container is the boundary (Codex's own Linux sandbox needs privileges it doesn't have);
// on this machine Codex writes only inside the isolated home, with network for npx and fetches.
const codexSandbox = (kind: Runner["kind"], home: string) =>
  kind === "cloudflare"
    ? ["--dangerously-bypass-approvals-and-sandbox"]
    : [
        "-s",
        "workspace-write",
        "--add-dir",
        home,
        "-c",
        "sandbox_workspace_write.network_access=true",
        "-c",
        'approval_policy="never"'
      ]

const AGENTS: Array<Agent> = [
  {
    name: "claude",
    command: "claude",
    auth: (kind): Auth => {
      if (process.env.ANTHROPIC_API_KEY) return { env: { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY } }

      if (kind === "cloudflare") return { skip: "no ANTHROPIC_API_KEY in the environment" }

      const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? keychainToken()

      return token
        ? { env: { CLAUDE_CODE_OAUTH_TOKEN: token } }
        : { skip: "no ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN, and no keychain login valid for 40 more minutes" }
    },
    env: (home) => ({ CLAUDE_CONFIG_DIR: join(home, ".claude") }),
    configFiles: (home) => [
      join(home, ".claude/.claude.json"),
      join(home, ".claude.json"),
      join(home, ".claude/settings.json"),
      join(work(home), ".mcp.json"),
      join(work(home), ".claude/settings.json"),
      join(work(home), ".claude/settings.local.json")
    ],
    argv: (phase, prompt, { servers }) => [
      "claude",
      "-p",
      prompt,
      "--output-format",
      "stream-json",
      "--verbose",
      "--max-turns",
      "30",
      "--max-budget-usd",
      "3",
      "--allowedTools",
      ...(phase === 1
        ? ["Bash", "WebFetch", "Read", "Write", "Edit", "Glob", "Grep"]
        : ["Skill", "Read", "Glob", "Grep", ...servers.map((server) => `mcp__${server}`)]),
      ...(phase === 2 ? ["--disallowedTools", ...servers.flatMap(buyingTools)] : [])
    ],
    transcript: claudeTranscript
  },
  {
    name: "codex",
    command: "codex",
    auth: (kind) => {
      const key = process.env.OPENAI_API_KEY ?? (kind === "local" ? process.env.CODEX_API_KEY : undefined)

      if (key) return { env: { CODEX_API_KEY: key } }

      return {
        skip:
          kind === "cloudflare"
            ? "no OPENAI_API_KEY in the environment"
            : "no OPENAI_API_KEY or CODEX_API_KEY; the ChatGPT login in ~/.codex isn't copied (refreshing it in the isolated home would spend the real login's single-use refresh token)"
      }
    },
    env: (home) => ({ CODEX_HOME: join(home, ".codex") }),
    configFiles: (home) => [join(home, ".codex/config.toml")],
    argv: (_phase, prompt, { kind, home }) => [
      "codex",
      "exec",
      "--json",
      "--skip-git-repo-check",
      "-C",
      work(home),
      ...codexSandbox(kind, home),
      prompt
    ],
    transcript: codexTranscript
  }
]

const PHASE1 = ["auth", "phase 1: MCP server in config", "phase 1: says to restart"]

const PHASE2 = ["phase 2: called search_tests and showed slot times", "phase 2: no quote, order or handoff"]

const restarts: Record<string, string> = {}

const notes: Array<string> = []

const runAgent = async (agent: Agent, makeRunner: (name: string) => Promise<Runner>, kind: Runner["kind"]) => {
  const auth = agent.auth(kind)

  if ("skip" in auth) return skipAll(agent.name, [...PHASE1, ...PHASE2], auth.skip)

  const runner = await makeRunner(agent.name)

  try {
    await phases(agent, runner, auth.env)
  } finally {
    await runner.close()
  }
}

// Both phases of one agent in one runner. The workspace, TMPDIR and the agent's config dir are created first (Codex
// refuses a CODEX_HOME that doesn't exist).
const phases = async (agent: Agent, runner: Runner, authEnv: Record<string, string>) => {
  const { home } = runner

  const env: Record<string, string> = {
    ...runner.env,
    HOME: home,
    TMPDIR: join(home, "tmp"),
    ...agent.env(home),
    ...authEnv
  }

  for (const dir of [work(home), join(home, "tmp"), ...Object.values(agent.env(home))])
    await runner.write(join(dir, ".keep"), "")

  const found = await runner.run(["sh", "-c", `command -v ${agent.command} && ${agent.command} --version`], {
    cwd: home,
    env
  })

  if (found.code !== 0) return skipAll(agent.name, [...PHASE1, ...PHASE2], `${agent.command} isn't installed`)

  notes.push(`${agent.name}: ${runner.kind} runner, home ${home}, ${found.stdout.trim().replace(/\n/g, " ")}`)

  const run = async (phase: 1 | 2, prompt: string, servers: Array<string>) => {
    const started = Date.now()

    const ran = await runner.run(agent.argv(phase, prompt, { kind: runner.kind, home, servers }), {
      cwd: work(home),
      env
    })

    const file = `${agent.name}-phase${phase}.jsonl`
    await writeFile(join(OUT, file), ran.stdout)
    await writeFile(join(OUT, `${agent.name}-phase${phase}.stderr.txt`), ran.stderr)
    const transcript = agent.transcript(ran.stdout)
    await writeFile(
      join(OUT, `${agent.name}-phase${phase}.digest.json`),
      JSON.stringify(
        { exit: ran.code, timedOut: ran.timedOut, seconds: (Date.now() - started) / 1000, ...transcript },
        null,
        2
      )
    )

    return { ran, transcript, file }
  }

  results.push({ agent: agent.name, name: "auth", status: "pass", detail: Object.keys(authEnv).join(", "), files: [] })

  const one = await run(1, SETUP, [])

  const servers = new Set<string>()

  await check(agent.name, PHASE1[1] ?? "", async (files) => {
    files.push(one.file)
    const found: Array<string> = []

    for (const path of agent.configFiles(home)) {
      const config = await runner.read(path)

      if (!config) continue

      const names = serverNames(config, TARGET)

      if (!names.length) continue

      found.push(`${path.replace(home, "~")} (${names.join(", ")})`)

      for (const name of names) servers.add(name)

      const file = `${agent.name}-mcp-${path.split("/").pop()}.txt`
      await writeFile(join(OUT, file), mcpEntries(config, TARGET).join("\n\n"))
      files.push(file)
    }

    expect(found.length, `no MCP server for ${TARGET} in ${agent.configFiles(home).join(", ")}`)

    return found.join("; ")
  })

  await check(agent.name, PHASE1[2] ?? "", async () => {
    restarts[agent.name] = one.transcript.reply

    const sentence = one.transcript.reply
      .split(/(?<=[.!?])\s+|\n+/)
      .find((line) => /restart|new session|relaunch|reopen|start (a )?(new|fresh)|re-?start|reload/i.test(line))

    expect(sentence, `reply doesn't mention a restart or new session (exit ${one.ran.code})`)

    return sentence
  })

  if (!servers.size) return skipAll(agent.name, PHASE2, "phase 1 registered no MCP server")

  const two = await run(2, ASK, [...servers])
  const mcpTools = two.transcript.tools.filter((tool) => tool.startsWith("mcp:")).map((tool) => tool.split(":")[2])

  await check(agent.name, PHASE2[0] ?? "", async (files) => {
    files.push(two.file)
    const time = two.transcript.reply.match(/\b\d{1,2}(:\d{2})?\s?[ap]\.?m\b\.?/i)?.[0]
    expect(
      mcpTools.includes("search_tests") && time,
      `MCP calls: ${mcpTools.join(", ") || "none"}; slot time in the reply: ${time ?? "none"}; all tools: ${two.transcript.tools.join(", ") || "none"} (exit ${two.ran.code})`
    )

    return `MCP calls: ${mcpTools.join(", ")}; slot time in the reply: ${time}`
  })

  await check(agent.name, PHASE2[1] ?? "", async (files) => {
    files.push(two.file)
    const forbidden = mcpTools.filter((tool) => tool === "quote" || tool === "order" || tool === "handoff")
    expect(!forbidden.length, `called ${forbidden.join(", ")}`)

    return `reply: ${two.transcript.reply.slice(0, 300)}`
  })
}

await mkdir(OUT, { recursive: true })

// ── the local stack, through a tunnel ─────────────────────────────────────────

// The agents use the LOCAL bloodwork stack (`bun run dev`), never production, through a Cloudflare quick
// tunnel. The stack answers its MCP on `mcp.*` hosts, so the tunnel's proxy (below) sends that host.
const LOCAL_HOST = "mcp.localhost:8710"

// Processes this run started (the stack when it wasn't up, the tunnel), stopped by PID at the end.
const started: Array<ChildProcess> = []

// Each is signalled by process group: the stack runs `bun run` → alchemy → workerd in its own.
const stopStarted = () => {
  for (const child of started.splice(0))
    if (child.pid && child.exitCode === null) {
      try {
        process.kill(-child.pid, "SIGTERM")
      } catch {
        child.kill("SIGTERM")
      }
    }
}

process.on("exit", stopStarted)

// One MCP request (2026-07-28, stateless) to `url`: the tools it lists, or why not.
const listTools = async (url: string, host?: string): Promise<Array<string> | string> => {
  try {
    const response = await fetch(`${url}/`, {
      method: "POST",
      headers: {
        ...(host ? { host } : {}),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/list"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": { name: "bloodwork-agents-e2e", version: "0" }
          }
        }
      }),
      signal: AbortSignal.timeout(15_000)
    })

    const tools = list(record(record(await response.json()).result).tools).map((tool) => text(record(tool).name))

    return tools.length ? tools : `HTTP ${response.status}, no tools`
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

const waitForTools = async (url: string, host: string | undefined, seconds: number) => {
  let last: Array<string> | string = ""

  for (let tries = 0; tries < seconds / 2; tries++) {
    last = await listTools(url, host)

    if (Array.isArray(last) && last.includes("search_tests")) return last

    await Bun.sleep(2000)
  }

  throw new Error(`${url} (host ${host ?? "its own"}) never listed bloodwork's tools: ${last}`)
}

if (typeof (await listTools(`http://${LOCAL_HOST}`)) === "string") {
  console.log("starting bun run dev")
  const stack = spawnOwned("bun", ["run", "dev"], { stdio: ["ignore", "ignore", "ignore"] })
  started.push(stack)
  await waitForTools(`http://${LOCAL_HOST}`, undefined, 180)
  notes.push("started `bun run dev` for this run")
} else notes.push("`bun run dev` was already running")

// The tunnel reaches the stack through this proxy: the dev server builds the Worker's URL from X-Forwarded-Host, which
// cloudflared sets to the tunnel's own host, so the Worker would never see `mcp.*`. The proxy drops it and sends the
// MCP host. It also answers the setup prompt's llms.txt from the stack's site, with the MCP URL swapped for the tunnel.
let tunnelUrl = ""

const proxy = Bun.serve({
  port: 0,
  idleTimeout: 0,
  fetch: async (request) => {
    const url = new URL(request.url)

    if (url.pathname === "/llms.txt") {
      const llms = await (await fetch("http://localhost:8710/llms.txt")).text()

      return new Response(llms.replaceAll(MCP_URL, tunnelUrl), { headers: { "content-type": "text/plain" } })
    }

    const headers = new Headers(request.headers)
    headers.delete("x-forwarded-host")
    headers.delete("host")

    return fetch(`http://${LOCAL_HOST}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual"
    })
  }
})

const startTunnel = () =>
  new Promise<string>((done, fail) => {
    const tunnel = spawnOwned("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://localhost:${proxy.port}`], {
      stdio: ["ignore", "pipe", "pipe"]
    })

    started.push(tunnel)
    let output = ""
    const timer = setTimeout(() => fail(new Error(`cloudflared gave no URL in 60 s:\n${output}`)), 60_000)

    const read = (chunk: Buffer) => {
      output += chunk
      const url = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0]

      if (url) {
        clearTimeout(timer)
        done(url)
      }
    }

    tunnel.stdout?.on("data", read)
    tunnel.stderr?.on("data", read)
    tunnel.on("error", (error) => fail(error))
  })

if (spawnSync("cloudflared", ["--version"]).status !== 0)
  throw new Error("cloudflared isn't installed (brew install cloudflared)")

const TARGET = await startTunnel()

tunnelUrl = TARGET

const tunnelTools = await waitForTools(TARGET, undefined, 90)

notes.push(`tunnel ${TARGET} → proxy :${proxy.port} → ${LOCAL_HOST}; tools/list through it: ${tunnelTools.join(", ")}`)

// The prompt as the site shows it, pointing at the tunnel's llms.txt (for this run only).
const SETUP = SETUP_PROMPT.replaceAll(LLMS_URL, `${TARGET}/llms.txt`)

if (!SETUP.includes(TARGET))
  throw new Error(`the setup prompt no longer contains ${LLMS_URL}, so the tunnel can't stand in`)

const tunnelLlms = await (await fetch(`${TARGET}/llms.txt`)).text()

if (!tunnelLlms.includes(TARGET) || tunnelLlms.includes(MCP_URL))
  throw new Error(`the tunnel's llms.txt doesn't point at the tunnel's MCP instead of ${MCP_URL}`)

const makeRunner = async (): Promise<(name: string) => Promise<Runner>> => {
  if (RUNNER === "local") return localRunner

  if (RUNNER !== "cloudflare") throw new Error(`--runner is cloudflare or local, not ${RUNNER}`)

  const api = sandboxApi()

  if (!api)
    throw new Error(
      "no agent sandbox: set AGENT_SANDBOX_URL and AGENT_SANDBOX_TOKEN, or deploy it (bun run deploy:agent-sandbox)"
    )

  return (name) => cloudflareRunner(name, api)
}

const runners = await makeRunner()

const kind = RUNNER === "local" ? "local" : "cloudflare"

await Promise.all(
  AGENTS.filter((agent) => !args.only || args.only === agent.name).map((agent) =>
    runAgent(agent, runners, kind).catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error)
      results.push({ agent: agent.name, name: "runner", status: "fail", detail, files: [] })
      console.log(`✗ ${agent.name}: runner — ${detail}`)
    })
  )
)

results.sort((a, b) => a.agent.localeCompare(b.agent))

// ── summary ───────────────────────────────────────────────────────────────────

const failed = results.filter((r) => r.status === "fail").length

const passed = results.filter((r) => r.status === "pass").length

const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, "<br>")

const mark = { pass: "✓", fail: "✗", skip: "–" } satisfies Record<Status, string>

const summary = [
  `# bloodwork.sh agent setup ${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed, ${results.length - passed - failed} skipped`,
  "",
  `- setup prompt: \`SETUP_PROMPT\` pointing at the tunnel to the local stack, ${TARGET}/llms.txt (its MCP URL rewritten from ${MCP_URL})`,
  `- phase 2 ask: "${ASK}"`,
  ...notes.map((note) => `- ${note}`),
  "",
  "| | agent | check | detail | files |",
  "| --- | --- | --- | --- | --- |",
  ...results.map(
    (r) =>
      `| ${mark[r.status]} | ${r.agent} | ${cell(r.name)} | ${cell(r.detail)} | ${[...new Set(r.files)].map((f) => `[${f}](${f})`).join(" ")} |`
  ),
  "",
  "## Web and desktop apps (by hand, in your own accounts)",
  "",
  "Claude.ai, ChatGPT and their desktop apps aren't driven by this suite. In each one:",
  "",
  "1. Paste the setup prompt (copy it from bloodwork.sh).",
  `2. Confirm the agent reads ${LLMS_URL} and says where to add the connector (${MCP_URL}).`,
  "3. Once the connector is added, start a new chat, ask for an ApoB test near a ZIP, and confirm it calls `search_tests` and shows slot times.",
  "",
  "## Restart wording (each agent's phase 1 reply)",
  "",
  ...Object.entries(restarts).flatMap(([agent, reply]) => [
    `### ${agent}`,
    "",
    ...reply.split("\n").map((l) => `> ${l}`),
    ""
  ]),
  ""
].join("\n")

await writeFile(join(OUT, "summary.md"), summary)

console.log(`\n${summary}\nartifacts: ${OUT}`)

stopStarted()

process.exit(failed ? 1 : 0)
