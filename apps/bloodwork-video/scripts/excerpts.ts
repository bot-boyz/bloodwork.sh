// Writes src/excerpts.gen.json: the code the video shows, read from the repo at the lines named here, so every
// excerpt on screen is the real source with its real line numbers. `dev` and `render` run it first; rerun it after
// the source moves, and keep VO.md's file:line notes in step.
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const ROOT = join(import.meta.dir, "../../..")

// effect-monetization as packages/payments resolves it: its published source, labelled by the package's own paths.
const MONETIZATION = join(dirname(Bun.resolveSync("effect-monetization", join(ROOT, "packages/payments"))), "..")

const MONETIZATION_VERSION: string = JSON.parse(readFileSync(join(MONETIZATION, "package.json"), "utf8")).version

const EXCERPTS = {
  monetization: [
    { file: "effect-monetization/src/mcp.ts", ranges: [[94, 98]] },
    {
      file: "effect-monetization/src/index.ts",
      ranges: [
        [193, 197],
        [215, 219]
      ]
    },
    { file: "effect-monetization/src/rails/X402.ts", ranges: [[276, 280]] },
    {
      file: "packages/payments/index.ts",
      ranges: [
        [84, 86],
        [112, 115]
      ]
    }
  ]
} as const

/** A source line, or `n: null` where the excerpt skips lines. */
type Line = { key: string; n: number | null; text: string }

const excerpt = ({ file, ranges }: { file: string; ranges: ReadonlyArray<readonly [number, number]> }) => {
  const path = file.startsWith("effect-monetization/")
    ? join(MONETIZATION, file.slice("effect-monetization/".length))
    : join(ROOT, file)

  const source = readFileSync(path, "utf8").split("\n")
  const picked = ranges.map(([from, to]) => source.slice(from - 1, to).map((text, i) => ({ n: from + i, text })))

  const indent = Math.min(
    ...picked.flat().flatMap(({ text }) => (text.trim() ? [text.length - text.trimStart().length] : []))
  )

  const lines: Array<Line> = []

  picked.forEach((range, i) => {
    if (i > 0) lines.push({ key: `gap-${range[0]!.n}`, n: null, text: "" })
    lines.push(...range.map(({ n, text }) => ({ key: `${n}`, n, text: text.slice(indent) })))
  })

  const label = ranges.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ")

  return {
    file,
    label: `${file.replace("effect-monetization/", `effect-monetization@${MONETIZATION_VERSION}/`)}:${label}`,
    lines
  }
}

const out = Object.fromEntries(Object.entries(EXCERPTS).map(([id, blocks]) => [id, blocks.map(excerpt)]))

writeFileSync(join(import.meta.dir, "../src/excerpts.gen.json"), `${JSON.stringify(out, null, 2)}\n`)
