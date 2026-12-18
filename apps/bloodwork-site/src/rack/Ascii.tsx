// A block of monospace text drawn from cells that each carry a tone, rendered as runs of same-toned spans, so the
// still frame and the glass are real text in Plex Mono (crisp, selectable by nobody: the rack is aria-hidden).

export type Tone = "none" | "glass" | "on" | "label" | "labelOn" | "oxblood" | "clot" | "blood" | "arterial"

export type Cell = { readonly ch: string; readonly tone: Tone }

const TONE_CLASS: Record<Tone, string | undefined> = {
  none: undefined,
  glass: "text-ash/60",
  on: "text-arterial",
  label: "text-ash",
  labelOn: "text-bone",
  oxblood: "text-oxblood",
  clot: "text-clot",
  blood: "text-blood",
  arterial: "text-arterial"
}

// The still frame's colour steps, darkest first, each up to its heat.
const HEAT_STEPS: readonly [number, Tone][] = [
  [0.4, "oxblood"],
  [0.62, "clot"],
  [0.85, "blood"]
]

export const heatTone = (heat: number): Tone => HEAT_STEPS.find(([upTo]) => heat < upTo)?.[1] ?? "arterial"

// Runs keyed by the column they start at.
const runs = (line: readonly Cell[]) => {
  const out: { at: number; text: string; tone: Tone }[] = []
  line.forEach((cell, at) => {
    const last = out[out.length - 1]

    if (last && (last.tone === cell.tone || cell.ch === " ")) last.text += cell.ch
    else out.push({ at, text: cell.ch, tone: cell.tone })
  })

  return out
}

// Lines keyed by their row.
export const toRows = (lines: readonly (readonly Cell[])[]) => lines.map((cells, row) => ({ row, cells }))

export const AsciiLines = ({ lines }: { lines: readonly (readonly Cell[])[] }) =>
  toRows(lines).map(({ row, cells }) => (
    <span key={row} className="block h-[1.2em]">
      {runs(cells).map((run) => (
        <span key={run.at} className={TONE_CLASS[run.tone]}>
          {run.text}
        </span>
      ))}
    </span>
  ))
