// The desktop hosts' runner: a Lume macOS VM cloned from the signed-in seed (`bw-seed`), booted headless, and driven
// through Cua Driver's MCP. A clone is an APFS copy, so it costs a second; it's deleted after the run. Apple allows two
// macOS guests at once. Watch one with `lume attach <name>`.
//
// The seed has Claude and ChatGPT desktop signed in, CuaDriver.app granted Accessibility and Screen Recording (with
// macOS's direct-capture consent given once through `cua-driver permissions grant`), auto-login (autoLoginUser +
// /etc/kcpassword), and the hosts' ssh key in authorized_keys. The MCP goes over plain ssh with that key: `lume ssh`
// doesn't pass stdin through, so it can't carry a stdio MCP. Each clone keeps the seed's machine identifier, opens
// CuaDriver.app (whose daemon `cua-driver mcp` proxies through) and relaunches both apps with accessibility on.
import { homedir } from "node:os"
import { join } from "node:path"
import { Option, Schema } from "effect"

/** The key the suite reaches the VMs with (made once with ssh-keygen; its .pub is in the seed's authorized_keys). */
const KEY = join(homedir(), ".local/share/bloodwork/hosts/lume_ed25519")

const VmInfo = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      ipAddress: Schema.optional(Schema.NullOr(Schema.String)),
      machineIdentifier: Schema.optional(Schema.NullOr(Schema.String))
    })
  )
)

const SEED = "bw-seed"

// Async, so waiting on a booting VM doesn't stall the suite's other lanes (their agents' output, their polls).
const lume = async (...args: Array<string>) => {
  const child = Bun.spawn(["lume", ...args], { stdout: "pipe", stderr: "pipe" })

  const [stdout, stderr, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited
  ])

  return { stdout, stderr, status }
}

const ok = async (name: string, command: string) => (await lume("ssh", name, command)).status === 0

/** Retries `ready` every `ms` up to `tries` times; whether it came true. */
const poll = async (tries: number, ms: number, ready: () => Promise<boolean>) => {
  for (let i = 0; i < tries; i++) {
    if (await ready()) return true

    await Bun.sleep(ms)
  }

  return ready()
}

/** `lume get <name>`'s JSON, after any log lines lume prints first (e.g. "Cleaned up stale session file"). */
const vmInfo = async (name: string) => {
  const out = (await lume("get", name, "--format", "json")).stdout

  return Option.getOrUndefined(Schema.decodeUnknownOption(VmInfo)(out.slice(Math.max(0, out.indexOf("[")))))?.[0]
}

/**
 * A booted clone of the seed, its Cua Driver MCP (`server`, one `--mcp-config` server for loop.ts) and how to delete it;
 * or why there's none: no seed, or one not marked ready (`touch ~/.bw-seed-ready` in it, after signing in and
 * granting), which the clone shows as well as the seed would.
 *
 * The clone keeps the seed's machine identifier: under a new one, macOS takes it for another Mac and runs its
 * "MiniBuddy" Setup Assistant (an Apple Account sign-in) over every window. Claude and ChatGPT are relaunched with
 * `--force-renderer-accessibility`: both are Electron, whose web content is in the accessibility tree only when
 * Chromium is told to build it.
 */
export const cloneSeed = async (name: string) => {
  const machine = (await vmInfo(SEED))?.machineIdentifier

  if (!machine) return { skip: `no ${SEED} VM (or no machine identifier for it)` }

  const cloned = await lume("clone", SEED, name)

  if (cloned.status !== 0) throw new Error(`lume clone: ${cloned.stderr}`)

  const remove = async () => {
    await lume("stop", name)
    await lume("delete", name, "--force")
  }

  await lume("set", name, "--machine-identifier", machine)
  await lume("run", name, "--detach", "--display", "none")

  if (!(await poll(60, 3000, () => ok(name, "true")))) {
    await remove()
    throw new Error(`${name} never answered ssh`)
  }

  if (!(await ok(name, "test -f ~/.bw-seed-ready"))) {
    await remove()

    return {
      skip: `${SEED} isn't marked ready: sign the apps in, grant CuaDriver.app, then touch ~/.bw-seed-ready in it`
    }
  }

  await poll(30, 2000, () => ok(name, "who | grep -q console"))
  await lume("ssh", name, "open -a /Applications/CuaDriver.app")
  await poll(30, 2000, () => ok(name, "pgrep -f 'cua-driver serve'"))

  for (const app of ["Claude", "ChatGPT"]) {
    await lume("ssh", name, `osascript -e 'quit app "${app}"'`)
    await lume("ssh", name, `sleep 2; open -a /Applications/${app}.app --args --force-renderer-accessibility`)
  }

  const ip = (await vmInfo(name))?.ipAddress

  if (!ip) {
    await remove()
    throw new Error(`no IP address for ${name}`)
  }

  return {
    name,
    server: {
      command: "ssh",
      args: [
        "-i",
        KEY,
        "-o",
        "StrictHostKeyChecking=no",
        "-o",
        "UserKnownHostsFile=/dev/null",
        "-o",
        "LogLevel=ERROR",
        `lume@${ip}`,
        "/Users/lume/.local/bin/cua-driver",
        "mcp"
      ]
    },
    remove
  }
}
