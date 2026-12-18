// The e2e harness: checks (pass / fail / skip), their artifacts, and the summary report.
import "./local.ts"
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"

export const OUT = resolve(`.e2e/${new Date().toISOString().replace(/[:.]/g, "-")}`)

await mkdir(OUT, { recursive: true })

// ── checks ────────────────────────────────────────────────────────────────────

type Status = "pass" | "fail" | "skip"

const MARK: Record<Status, string> = { pass: "✓", fail: "✗", skip: "-" }

interface Result {
  readonly group: string
  readonly name: string
  readonly status: Status
  readonly detail: string
  readonly artifacts: Array<string>
}

export const results: Array<Result> = []

class Skip extends Error {}

let group = ""

/** Sets the group name (and artifact prefix) for the checks that follow. */
export const section = (name: string) => {
  group = name
}

export class Check {
  readonly artifacts: Array<string> = []
  readonly notes: Array<string> = []
  expect(condition: unknown, message: string) {
    if (!condition) throw new Error(message)
  }
  /** Asserts `actual` is within `tolerance` of `expected`. */
  near(actual: number, expected: number, tolerance: number, label: string) {
    this.expect(Math.abs(actual - expected) <= tolerance, `${label}: ${actual}, expected ${expected} ±${tolerance}`)
  }
  note(message: string) {
    this.notes.push(message)
  }
  skip(reason: string): never {
    throw new Skip(reason)
  }
  /** Writes an artifact next to summary.md (prefixed with the group) and returns its absolute path. */
  async save(name: string, data: Uint8Array | string) {
    const file = `${group}-${name}`
    await writeFile(`${OUT}/${file}`, data)
    this.artifacts.push(file)

    return `${OUT}/${file}`
  }
}

export const check = async (name: string, run: (c: Check) => Promise<void>) => {
  const c = new Check()
  const started = performance.now()
  let status: Status = "pass"
  let detail = ""

  try {
    await run(c)
    detail = c.notes.join("; ")
  } catch (error) {
    status = error instanceof Skip ? "skip" : "fail"
    detail = error instanceof Error ? error.message : String(error)
  }

  results.push({ group, name, status, detail, artifacts: c.artifacts })
  const mark = MARK[status]
  console.log(
    `${mark} ${group}: ${name} (${Math.round(performance.now() - started)} ms)${status === "pass" ? "" : ` — ${detail.slice(0, 200)}`}`
  )
}
// ── HTTP ──────────────────────────────────────────────────────────────────────

/** Parsed JSON as `JSON.parse` types it: checks assert its shape at runtime. */
export type Json = ReturnType<typeof JSON.parse>

export const reachable = async (url: string) => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(5000) })).ok
  } catch {
    return false
  }
}

// ── report ────────────────────────────────────────────────────────────────────

const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ")

export const report = async () => {
  const count = (status: Status) => results.filter((result) => result.status === status).length
  const failed = count("fail")

  const summary = [
    `# e2e ${failed === 0 ? "passed" : "FAILED"}: ${count("pass")} passed, ${failed} failed, ${count("skip")} skipped (${results.length} checks)`,
    "",
    ...(failed === 0
      ? []
      : [
          "## failures",
          "",
          ...results.filter((r) => r.status === "fail").map((r) => `- **${r.group}: ${r.name}** — ${cell(r.detail)}`),
          ""
        ]),
    "| | group | check | detail | artifacts |",
    "| --- | --- | --- | --- | --- |",
    ...results.map(
      (result) =>
        `| ${result.status === "skip" ? "skipped" : MARK[result.status]} | ${result.group} | ${cell(result.name)} | ${cell(result.detail)} | ${result.artifacts.map((file) => `[${file}](${file})`).join(" ")} |`
    ),
    ""
  ].join("\n")

  await writeFile(`${OUT}/summary.md`, summary)

  return { summary, failed }
}
