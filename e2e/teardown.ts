// Stacks never outlive the e2e that started them (owned.ts). For each way an e2e can end, a child e2e starts
// bloodwork's `alchemy dev` with spawnOwned, as every suite's stack starts (alchemy, its sidecar and workerd, on :8710),
// and ends that way; then no process of the stack's may be left. Run with no stack up: `bun e2e/teardown.ts`.
import { spawn } from "node:child_process"
import { resolve } from "node:path"
import { check, report, section } from "./harness.ts"
import { spawnOwned } from "./owned.ts"

const REPO = resolve(import.meta.dir, "..")

const WAYS = ["process.exit", "throw", "SIGINT", "SIGTERM", "SIGHUP", "SIGKILL", "stopped early"] as const

// ── the child: an e2e that starts a stack and ends one way ────────────────────

const way = WAYS.find((name) => name === process.argv[2])

if (way) {
  const stack = spawnOwned("bun", ["alchemy", "dev", "-c", "apps/bloodwork/alchemy.run.ts"], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"]
  })

  let output = ""

  await new Promise<void>((done) => {
    const read = (chunk: Buffer) => {
      output += chunk.toString()

      if (output.includes("Done: ")) done()
    }

    stack.stdout?.on("data", read)
    stack.stderr?.on("data", read)
  })
  console.log("READY")

  // The stack and its watchdog quit by themselves, while this process lives on until the runner signals it.
  if (way === "stopped early" && stack.pid) process.kill(-stack.pid, "SIGTERM")

  if (way === "process.exit") process.exit(1)

  if (way === "throw") throw new Error("an e2e that throws before its finally")

  // Signalled by the runner.
  await Bun.sleep(600_000)
} else {
  // ── the runner ──────────────────────────────────────────────────────────────

  const table = async () =>
    (await new Response(Bun.spawn(["ps", "-A", "-o", "pid=,command="]).stdout).text())
      .trim()
      .split("\n")
      .map((line) => line.trim())
      .filter(
        (line) =>
          (line.includes(REPO) || /\balchemy dev\b|\bwatchdog \d+ \d+$/.test(line)) && !line.includes("e2e/teardown.ts")
      )

  // Stray processes from before this run (an earlier, unowned stack's workerd) aren't this run's to judge.
  const before = new Set(await table())

  /** The stack's processes (alchemy, its sidecar, workerd, the watchdog) this run started. */
  const ours = async () => (await table()).filter((line) => !before.has(line))

  const listening = async () =>
    (await new Response(Bun.spawn(["lsof", "-nP", "-iTCP:8700-8710", "-sTCP:LISTEN"]).stdout).text()).trim()

  const settle = async (deadline: number) => {
    while (Date.now() < deadline) {
      if ((await ours()).length === 0 && (await listening()) === "") return
      await Bun.sleep(500)
    }
  }

  if ((await listening()) !== "") throw new Error(`stop every stack first:\n${await listening()}`)

  section("teardown")

  for (const ending of WAYS)
    await check(`an e2e ended by ${ending} leaves no process of its stack`, async (c) => {
      const child = spawn("bun", [import.meta.path, ending], { cwd: REPO, stdio: ["ignore", "pipe", "inherit"] })
      const exited = new Promise<number | null>((done) => child.once("exit", (code) => done(code)))

      await new Promise<void>((done, fail) => {
        const timer = setTimeout(() => fail(new Error("the stack wasn't up within 2 minutes")), 120_000)

        child.stdout?.on("data", (chunk: Buffer) => {
          if (chunk.toString().includes("READY")) {
            clearTimeout(timer)
            done()
          }
        })
        void exited.then(() => fail(new Error("the child e2e exited before its stack was up")))
      })

      const running = (await ours()).length

      c.expect(running > 0, "no stack processes while the stack was up")

      if (ending === "stopped early") {
        await settle(Date.now() + 15_000)
        c.expect(
          (await ours()).length === 0,
          `left after its stop ran, while the e2e lived on:\n${(await ours()).join("\n")}`
        )
        child.kill("SIGTERM")
      }

      // SAFETY: the endings of WAYS that start with SIG are signal names.
      if (ending.startsWith("SIG")) child.kill(ending as NodeJS.Signals)

      const code = await exited

      await settle(Date.now() + 30_000)

      const left = await ours()

      c.expect(left.length === 0, `left ${left.length}:\n${left.join("\n")}`)
      c.expect((await listening()) === "", `still listening:\n${await listening()}`)
      c.note(`${running} processes while up; the e2e exited ${code ?? "by signal"}; none left`)
    })

  const { summary, failed } = await report()

  console.log(`\n${summary}`)
  process.exit(failed === 0 ? 0 : 1)
}
