// bloodwork's Effect Cluster Durable Object pool, through the dev-only probe workflow that shares the orders' pool
// (apps/bloodwork/src/probeWorkflowLive.ts), under `alchemy dev`: a run is started, `alchemy dev` is killed (SIGKILL,
// its whole process group) while the run waits on a 25 s DurableClock, and started again; the run must wake on its own
// when the clock is due, run the remaining activities, then wait on its `Drawn` deferred until the dev route signals
// it. Each activity logs one line when it runs (a replay reads the stored result and doesn't), so across both dev logs
// each must appear exactly once.
//
//   bun e2e/bloodwork-cluster.ts
//
// Artifacts (timeline.json, both dev logs, summary.md) go to .e2e/<timestamp>/bloodwork-cluster/.
import type { ChildProcess } from "node:child_process"
import { mkdirSync } from "node:fs"
import { resolve } from "node:path"
import { OUT } from "./harness.ts"
import { spawnOwned } from "./owned.ts"

const REPO = resolve(import.meta.dir, "..")

const DIR = resolve(OUT, "bloodwork-cluster")

const URL = "http://localhost:8710"

const STAGE = "dev-bloodwork"

const WAIT_SECONDS = 25

const ACTIVITIES = ["createJunctionOrder", "bookSlot", "emailRequisition"] as const

mkdirSync(DIR, { recursive: true })

const timeline: Array<{ at: string; event: string; detail?: unknown }> = []

const mark = (event: string, detail?: unknown) => {
  timeline.push({ at: new Date().toISOString(), event, ...(detail === undefined ? {} : { detail }) })
  console.log(`· ${event}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`)
}

const checks: Array<{ name: string; ok: boolean; detail: string }> = []

const check = (name: string, ok: boolean, detail = "") => {
  checks.push({ name, ok, detail })
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` (${detail})` : ""}`)
}

const until = async <A>(what: string, probe: () => Promise<A | undefined>, timeout: number): Promise<A> => {
  const deadline = Date.now() + timeout

  while (Date.now() < deadline) {
    const value = await probe().catch(() => undefined)

    if (value !== undefined) return value
    await Bun.sleep(500)
  }

  throw new Error(`timed out waiting for ${what}`)
}

// The first page after a cold start is Vite's SSR (over a second after a SIGKILL restart); a closed port fails at once.
const listening = () =>
  fetch(URL, { signal: AbortSignal.timeout(10_000) }).then(
    () => true,
    () => false
  )

interface Dev {
  readonly process: ChildProcess
  readonly log: () => string
  readonly file: string
}

/** `alchemy dev` for the bloodwork stack, in its own process group, until its `Done:` line. */
const startDev = async (name: string): Promise<Dev> => {
  const file = resolve(DIR, `${name}.log`)
  const sink = Bun.file(file).writer()
  let text = ""

  const child = spawnOwned("bun", ["alchemy", "dev", "-c", "apps/bloodwork/alchemy.run.ts", "--stage", STAGE], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"]
  })

  const read = (chunk: Buffer) => {
    text += chunk.toString()
    void sink.write(chunk)
    void sink.flush()
  }

  child.stdout?.on("data", read)
  child.stderr?.on("data", read)
  await until("alchemy dev's Done line", async () => (text.includes("Done: ") ? true : undefined), 180_000)
  await until("the Worker", async () => ((await listening()) ? true : undefined), 30_000)
  mark(`${name}: alchemy dev up`, { pid: child.pid })

  return { process: child, log: () => text, file }
}

/** Every process descended from `root`: alchemy runs workerd in process groups of its own. */
const descendants = async (root: number) => {
  const table = (await new Response(Bun.spawn(["ps", "-A", "-o", "pid=,ppid="]).stdout).text())
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number))

  const found = new Set([root])

  for (let grew = true; grew;) {
    grew = false

    for (const [pid, ppid] of table) {
      if (pid !== undefined && ppid !== undefined && found.has(ppid) && !found.has(pid)) {
        found.add(pid)
        grew = true
      }
    }
  }

  return [...found]
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)

    return true
  } catch {
    return false
  }
}

/**
 * Kill `alchemy dev` and every process under it (workerd included) at once, as a crash would. A signal to its process
 * group alone would leave workerd running on the same storage, still waking the run.
 */
const killDev = async (dev: Dev) => {
  if (dev.process.pid === undefined) return
  const pids = await descendants(dev.process.pid)

  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL")
    } catch {}
  }

  await until("every dev process to exit", async () => (pids.some(alive) ? undefined : true), 15_000)
  await until("the Worker to stop answering", async () => ((await listening()) ? undefined : true), 30_000)

  return pids.length
}

const json = async (method: string, path: string) => {
  const response = await fetch(`${URL}${path}`, { method })
  const body = await response.json()

  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(body)}`)

  // SAFETY: the dev routes answer JSON objects (apps/bloodwork/src/index.ts).
  return body as { readonly _tag?: string; readonly executionId?: string; readonly result?: Result }
}

interface Result {
  readonly quoteId: string
  readonly steps: ReadonlyArray<{ readonly step: string; readonly at: number }>
  readonly drawnAt: string
}

const ran = (log: string, activity: string, quoteId: string) =>
  log.split("\n").filter((line) => line.includes(`bloodwork-activity ${activity} quote=${quoteId}`)).length

let dev: Dev | undefined

let failure: unknown

try {
  if (await listening()) throw new Error(`${URL} is already answering; stop that stack first`)

  const quoteId = `e2e-${Date.now()}`
  dev = await startDev("dev-1")
  const first = dev

  const startedAt = Date.now()
  const started = await json("POST", `/dev/workflow/${quoteId}/start?wait=${WAIT_SECONDS}`)
  const due = startedAt + WAIT_SECONDS * 1000
  mark("workflow started", { quoteId, executionId: started.executionId, clockDue: new Date(due).toISOString() })

  await until(
    "createJunctionOrder",
    async () => (ran(first.log(), "createJunctionOrder", quoteId) ? true : undefined),
    20_000
  )
  mark("createJunctionOrder ran; the run sleeps on its DurableClock")
  check("the run is suspended before the restart", (await json("GET", `/dev/workflow/${quoteId}`))._tag === "Running")

  const processes = await killDev(first)
  const killedAt = Date.now()
  mark("alchemy dev and its workerd killed (SIGKILL)", { processes, secondsBeforeClockDue: (due - killedAt) / 1000 })
  check("killed while the clock was pending", killedAt < due, `${((due - killedAt) / 1000).toFixed(1)} s before due`)
  dev = undefined

  dev = await startDev("dev-2")
  const second = dev
  mark("restarted", { secondsBeforeClockDue: (due - Date.now()) / 1000 })

  await until(
    "the run to wake and finish its activities",
    async () => (ran(second.log(), "emailRequisition", quoteId) ? true : undefined),
    WAIT_SECONDS * 1000 + 60_000
  )
  mark("bookSlot and emailRequisition ran after the restart")
  check(
    "the run is waiting on Drawn after its activities",
    (await json("GET", `/dev/workflow/${quoteId}`))._tag === "Running"
  )

  await json("POST", `/dev/workflow/${quoteId}/signal`)
  mark("Drawn signalled")

  const completed = await until(
    "the run to complete",
    async () => {
      const status = await json("GET", `/dev/workflow/${quoteId}`)

      return status._tag === "Completed" ? status.result : undefined
    },
    30_000
  )

  mark("workflow completed", completed)

  const at = (step: string) => completed.steps.find((s) => s.step === step)?.at ?? Number.NaN
  check("createJunctionOrder ran before the kill", at("createJunctionOrder") < killedAt)
  check("bookSlot ran once the clock was due, after the restart", at("bookSlot") >= due && at("bookSlot") > killedAt)
  check("emailRequisition ran after bookSlot", at("emailRequisition") >= at("bookSlot"))
  check("the result carries the signal", completed.drawnAt.length > 0 && completed.quoteId === quoteId)

  // Starting the same quote again is the same run: nothing runs twice.
  const again = await json("POST", `/dev/workflow/${quoteId}/start?wait=${WAIT_SECONDS}`)
  check("a repeat start is the same run", again.executionId === started.executionId)
  check("a repeat start leaves it completed", (await json("GET", `/dev/workflow/${quoteId}`))._tag === "Completed")
  await Bun.sleep(2000)

  const logs = first.log() + second.log()
  const counts = Object.fromEntries(ACTIVITIES.map((activity) => [activity, ran(logs, activity, quoteId)]))
  mark("activity executions across both runs of alchemy dev", counts)

  for (const activity of ACTIVITIES)
    check(`${activity} ran exactly once`, counts[activity] === 1, `${counts[activity]}×`)
  check("bookSlot ran in the restarted stack", ran(second.log(), "bookSlot", quoteId) === 1)
} catch (error) {
  failure = error
  console.error(error)
} finally {
  if (dev) await killDev(dev).catch(() => {})
}

const passed = failure === undefined && checks.every((c) => c.ok)

await Bun.write(resolve(DIR, "timeline.json"), `${JSON.stringify({ passed, timeline, checks }, null, 2)}\n`)

await Bun.write(
  resolve(DIR, "summary.md"),
  [
    `# bloodwork order workflow on Effect Cluster (Durable Object pool): ${passed ? "PASSED" : "FAILED"}`,
    "",
    `A run slept on a ${WAIT_SECONDS} s DurableClock while \`alchemy dev\` (stage \`${STAGE}\`) was killed and started again.`,
    "",
    ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` (${c.detail})` : ""}`),
    ...(failure === undefined ? [] : ["", "```", String(failure), "```"]),
    "",
    "Artifacts: `timeline.json`, `dev-1.log`, `dev-2.log`.",
    ""
  ].join("\n")
)

console.log(`\n${passed ? "PASSED" : "FAILED"}: ${DIR}`)

process.exit(passed ? 0 : 1)
