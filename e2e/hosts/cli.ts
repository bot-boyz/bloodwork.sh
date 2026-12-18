// The CLI hosts: Claude Code (`claude -p`) and Codex (`codex exec`), each in its own temporary home on this machine,
// never the developer's ~/.claude or ~/.codex (bloodwork-agents.ts's isolation, without its Cloudflare runner). Every
// session in one run shares the home, so the MCP server one session adds is there for the next. A session gets the
// shell (for installing and for paying with `mppx`), web fetch, and the bloodwork server's tools.
import { spawn, spawnSync } from "node:child_process"
import { createWriteStream } from "node:fs"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Option, Schema } from "effect"

type CliId = "claude-code" | "codex"

export interface CliHost {
  readonly id: CliId
  /** As ChatHost's: its lane, and the user agent its MCP calls arrive with. */
  readonly vendor: "anthropic" | "openai"
  readonly userAgent: RegExp
  /** Its credentials and config location, or why it can't run. */
  readonly env: (home: string) => { readonly vars: Record<string, string> } | { readonly skip: string }
  /** The files its MCP config can be in. */
  readonly configFiles: (home: string) => ReadonlyArray<string>
  readonly argv: (home: string, prompt: string) => ReadonlyArray<string>
}

const KeychainLogin = Schema.fromJsonString(
  Schema.Struct({ claudeAiOauth: Schema.Struct({ accessToken: Schema.String, expiresAt: Schema.Finite }) })
)

/** This Mac's Claude Code access token (not its refresh token, so nothing is rotated), when it has an hour left. */
const keychainToken = () => {
  const found = spawnSync("security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], {
    encoding: "utf8"
  })

  if (found.status !== 0) return undefined

  const login = Option.getOrUndefined(Schema.decodeUnknownOption(KeychainLogin)(found.stdout.trim()))

  return login && login.claudeAiOauth.expiresAt - Date.now() > 60 * 60_000 ? login.claudeAiOauth.accessToken : undefined
}

/** One variable from .env.prod, read alone: the stack this suite starts must never inherit production's keys. */
const prodKey = async (name: string) => {
  const file = await readFile(new URL("../../.env.prod", import.meta.url), "utf8").catch(() => "")

  return file
    .match(new RegExp(`^${name}=(.*)$`, "m"))?.[1]
    ?.trim()
    .replace(/^["']|["']$/g, "")
}

const openAiKey = process.env.OPENAI_API_KEY ?? (await prodKey("OPENAI_API_KEY"))

const work = (home: string) => join(home, "work")

export const CLI_HOSTS: ReadonlyArray<CliHost> = [
  {
    id: "claude-code",
    vendor: "anthropic",
    userAgent: /^claude-code\//,
    env: (home) => {
      const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? keychainToken()

      return token
        ? { vars: { CLAUDE_CODE_OAUTH_TOKEN: token, CLAUDE_CONFIG_DIR: join(home, ".claude") } }
        : { skip: "no CLAUDE_CODE_OAUTH_TOKEN, and no keychain login valid for an hour" }
    },
    configFiles: (home) => [
      join(home, ".claude/.claude.json"),
      join(home, ".claude.json"),
      join(work(home), ".mcp.json")
    ],
    argv: (_home, prompt) => [
      "claude",
      "-p",
      prompt,
      "--output-format",
      "stream-json",
      "--verbose",
      "--max-turns",
      "60",
      "--permission-mode",
      "bypassPermissions"
    ]
  },
  {
    id: "codex",
    vendor: "openai",
    // The same client as the ChatGPT desktop app's Codex mode, hence one lane with it.
    userAgent: /^codex-mcp-client\//,
    env: (home) =>
      openAiKey
        ? { vars: { CODEX_API_KEY: openAiKey, CODEX_HOME: join(home, ".codex") } }
        : { skip: "no OPENAI_API_KEY" },
    configFiles: (home) => [join(home, ".codex/config.toml")],
    argv: (home, prompt) => [
      "codex",
      "exec",
      "--json",
      "--skip-git-repo-check",
      "-C",
      work(home),
      "--dangerously-bypass-approvals-and-sandbox",
      prompt
    ]
  }
]

interface CliSession {
  readonly output: string
  readonly code: number | null
}

/**
 * A fresh home for one run, with the real ~/.tool-versions so asdf's node and npx resolve with HOME moved, and empty
 * agent config dirs (Codex refuses a CODEX_HOME that doesn't exist).
 */
export const freshHome = async (id: CliId) => {
  const home = await mkdtemp(join(tmpdir(), `bloodwork-hosts-${id}-`))
  await mkdir(work(home), { recursive: true })
  await mkdir(join(home, ".codex"), { recursive: true })
  await mkdir(join(home, ".claude"), { recursive: true })
  const toolVersions = await readFile(join(process.env.HOME ?? "", ".tool-versions"), "utf8").catch(() => undefined)

  if (toolVersions) await writeFile(join(home, ".tool-versions"), toolVersions)

  return home
}

/**
 * One session: the host's command with `prompt`, in the run's home, with `extra` in its environment, its output written
 * to `<transcript>.jsonl` as it streams (`tail -f` follows it). ASDF_DATA_DIR stays the real one, so asdf's shims (node,
 * npx) find their installs with HOME moved.
 */
export const session = async (
  host: CliHost,
  home: string,
  prompt: string,
  extra: Record<string, string>,
  transcript: string
): Promise<CliSession> => {
  const auth = host.env(home)

  if ("skip" in auth) return { output: `skipped: ${auth.skip}`, code: null }

  const [command, ...args] = host.argv(home, prompt)

  const child = spawn(command!, args, {
    cwd: work(home),
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: `${process.env.PATH ?? "/usr/bin:/bin"}:/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin`,
      HOME: home,
      ASDF_DATA_DIR: process.env.ASDF_DATA_DIR ?? join(process.env.HOME ?? "", ".asdf"),
      TMPDIR: tmpdir(),
      ...auth.vars,
      ...extra
    }
  })

  const file = createWriteStream(`${transcript}.jsonl`)
  let output = ""

  const take = (chunk: Buffer) => {
    output += chunk
    file.write(chunk)
  }

  child.stdout.on("data", take)
  child.stderr.on("data", take)

  const code = await new Promise<number | null>((done) => {
    const timer = setTimeout(() => child.kill("SIGTERM"), 15 * 60_000)
    child.on("exit", (exit) => {
      clearTimeout(timer)
      done(exit)
    })
  })

  file.end()

  return { output, code }
}

/** The host's MCP config files as one string, to see what a session added. */
export const configText = async (host: CliHost, home: string) =>
  (await Promise.all(host.configFiles(home).map((file) => readFile(file, "utf8").catch(() => "")))).join("\n")

/** A session's final answer: Claude Code's `result` line, or Codex's last agent message; else the output's tail. */
export const finalText = (output: string) => {
  const Line = Schema.fromJsonString(
    Schema.Struct({
      type: Schema.optional(Schema.String),
      result: Schema.optional(Schema.String),
      item: Schema.optional(
        Schema.Struct({ type: Schema.optional(Schema.String), text: Schema.optional(Schema.String) })
      )
    })
  )

  const lines = output.split("\n").flatMap((line) => Option.toArray(Schema.decodeUnknownOption(Line)(line)))
  const claude = lines.findLast((line) => line.type === "result")?.result
  const codex = lines.findLast((line) => line.item?.type === "agent_message")?.item?.text

  return claude ?? codex ?? output.slice(-2000)
}
