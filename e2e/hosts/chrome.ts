// The web hosts' Chrome profiles: one user-data-dir per test account, outside the repo and never the developer's own
// Chrome, each signed in once by hand and then run on its own DevTools port. We launch Chrome ourselves and
// chrome-devtools-mcp only attaches (`--browserUrl`): when it launched Chrome itself (Puppeteer's mock keychain),
// Chrome couldn't decrypt the cookies saved under the real keychain and deleted them, signing the profile out.
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const PROFILES = join(homedir(), ".local/share/bloodwork/hosts/chrome")

export interface Profile {
  /** The folder under PROFILES. */
  readonly name: string
  /** Its DevTools port. */
  readonly port: number
}

const listening = async (port: number) => {
  try {
    return (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).ok
  } catch {
    return false
  }
}

/** Starts the profile's Chrome on its port unless it's already there; throws when it was never signed in. */
export const ensureChrome = async ({ name, port }: Profile) => {
  if (await listening(port)) return

  const dir = join(PROFILES, name)

  if (!existsSync(dir)) throw new Error(`no Chrome profile at ${dir}: create it and sign in by hand first`)

  spawnSync("open", [
    "-na",
    "Google Chrome",
    "--args",
    `--user-data-dir=${dir}`,
    `--remote-debugging-port=${port}`,
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank"
  ])

  for (let waited = 0; waited < 20_000; waited += 500) {
    if (await listening(port)) return

    await Bun.sleep(500)
  }

  throw new Error(`Chrome for ${name} never opened DevTools on :${port}`)
}

/**
 * chrome-devtools-mcp attached to the profile's Chrome, as one `--mcp-config` server; pinned, so npx answers from its
 * cache instead of asking the registry on every step.
 */
export const chromeMcp = ({ port }: Profile) => ({
  command: "npx",
  args: ["-y", "chrome-devtools-mcp@1.13.0", "--browserUrl", `http://127.0.0.1:${port}`]
})

/** After a step: one blank tab left open, every tab the step opened closed (so the windows don't fill up). */
export const tidyTabs = async ({ port }: Profile) => {
  const base = `http://127.0.0.1:${port}/json`
  // SAFETY: DevTools' /json/list answers its targets, each with an id and a type.
  const targets = (await (await fetch(`${base}/list`)).json()) as Array<{ id: string; type: string }>
  const pages = targets.filter((target) => target.type === "page")
  await fetch(`${base}/new?about:blank`, { method: "PUT" })

  await Promise.all(pages.map((page) => fetch(`${base}/close/${page.id}`)))
}
