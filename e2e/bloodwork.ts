// The bloodwork e2es, each in its own process, one at a time, stopping at the first that fails. They share one dev
// stack (stage dev-bloodwork, :8710), started here once, after Junction's sandbox users are cleared once.
//
//   bun run e2e        every suite but the paths below
//   bun run e2e:all    those, plus cluster, junction and payments
//
// cluster goes first, before the shared stack: it starts and kills its own. results goes last: its retention checks
// run the cron years ahead and expire every dev order and quote. bloodwork-agents isn't here: it spends model tokens,
// so it runs by hand.
import { startStack } from "./bloodwork-artifacts.ts"

const all = process.argv[2] === "all"

const SUITES = [
  "email",
  "site",
  ...(all ? ["junction"] : []),
  "quotes",
  "orders",
  ...(all ? ["payments"] : []),
  "export",
  "widget",
  "results"
]

const run = (suite: string) => {
  console.log(`\n=== bloodwork-${suite}`)

  const { exitCode } = Bun.spawnSync(["bun", `e2e/bloodwork-${suite}.ts`], {
    cwd: `${import.meta.dir}/..`,
    stdio: ["inherit", "inherit", "inherit"],
    env: { ...process.env, BLOODWORK_SANDBOX_CLEARED: "1" }
  })

  if (exitCode !== 0) console.error(`bloodwork-${suite} failed (exit ${exitCode})`)

  return exitCode === 0
}

if (all && !run("cluster")) process.exit(1)

const stop = await startStack()

let passed = true

try {
  for (const suite of SUITES) if (!(passed = run(suite))) break
} finally {
  stop()
}

if (!passed) process.exit(1)

console.log(`\nall ${SUITES.length + (all ? 1 : 0)} bloodwork e2es passed`)
