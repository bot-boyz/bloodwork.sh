// The escape ledger: every type or lint escape in the tracked source (`as any`, `as unknown as`, `as never`, an
// explicit `any`, `@ts-*` directives, `oxlint-disable`) must be listed in debt.md, counted per file. Fails when a file has
// more than its row says (a new escape) or fewer (the row is stale), so the ledger stays true and only shrinks.
// `bun run check` runs it, and so does the pre-commit hook.

const ESCAPE =
  /\bas any\b|:\s*any\b|<any>|\bas unknown as\b|\bas never\b|@ts-expect-error|@ts-ignore|@ts-nocheck|oxlint-disable/g

// Vendored code and generated output aren't ours to change.
const SKIP = [
  /^apps\/bloodwork-site\/src\/mdxcn\//,
  /^apps\/bloodwork-site\/src\/routeTree\.gen\.ts$/,
  /^tools\/oxlint\/anti-slop\//,
  /\.d\.ts$/,
  /^scripts\/debt\.ts$/
]

// The e2es read untyped JSON field by field through an explicit `any` (oxlint's e2e override allows it), so there only
// the other escapes count.
const EXPLICIT_ANY = /:\s*any\b|<any>/

const counted = (path: string, escape: string) => !(path.startsWith("e2e/") && EXPLICIT_ANY.test(escape))

const ROOT = new URL("..", import.meta.url).pathname

const LEDGER = `${ROOT}debt.md`

const tracked = Bun.spawnSync(
  ["git", "ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx", "*.js"],
  {
    cwd: ROOT
  }
)
  .stdout.toString()
  .split("\n")
  .filter((path) => path && !SKIP.some((skip) => skip.test(path)))

const found = new Map<string, number>()

for (const path of tracked) {
  const file = Bun.file(`${ROOT}${path}`)

  if (!(await file.exists())) continue
  const count = ((await file.text()).match(ESCAPE) ?? []).filter((escape) => counted(path, escape)).length

  if (count > 0) found.set(path, count)
}

// Rows of the ledger's table: | `path` | count | why |
const listed = new Map<string, number>()

for (const [, path, count] of (await Bun.file(LEDGER).text()).matchAll(/^\|\s*`([^`]+)`\s*\|\s*(\d+)\s*\|/gm)) {
  listed.set(path!, Number(count))
}

const problems: Array<string> = []

for (const [path, count] of found) {
  const allowed = listed.get(path) ?? 0

  if (count > allowed)
    problems.push(
      `${path} has ${count} escape(s), debt.md allows ${allowed}. A new escape hides a type error. Fix: type it properly, or add a row with the reason to \`debt.md\`.`
    )
}

for (const [path, allowed] of listed) {
  const count = found.get(path) ?? 0

  if (count < allowed)
    problems.push(
      `${path} has ${count} escape(s), debt.md lists ${allowed}. The ledger only shrinks. Fix: lower its row in \`debt.md\` to ${count}${count === 0 ? " (remove it)" : ""}.`
    )
}

const total = [...found.values()].reduce((sum, count) => sum + count, 0)

if (problems.length > 0) {
  console.error(problems.join("\n"))
  process.exit(1)
}

console.log(`debt: ${total} escape(s) in ${found.size} file(s), all in debt.md`)
