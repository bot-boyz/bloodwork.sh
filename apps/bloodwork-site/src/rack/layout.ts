// The rack's geometry and which markers it shows, shared by the server render, the still frame and the GPU path.
// Everything is measured in character cells of IBM Plex Mono (advance 0.6em, line height 1.2em, so a cell is twice as
// tall as it is wide), and every vessel is drawn from the same ASCII: a ribbed cap, straight walls, a tapered foot.

import { type MarkerId, markerIndex, MARKERS } from "../content"

export const RAMP = " .:;+*#%@"

// The GPU scene's capacity (glyphs.wgsl documents its layout): vessel slots, falling drops, spill-pool columns, and
// the vec4 row where the vessels start.
export const MAX_VESSELS = 12

export const MAX_DROPS = 128

export const POOL_COLUMNS = 256

export const VESSEL_BASE = 4

// One vessel's four vec4 rows in the scene (glyphs.wgsl documents them), lengths in CSS px: the interior's bottom-left
// corner, its size in cells, the point it turns about, and the surface's tilt in rows across its width.
export const writeVessel = (
  scene: Float32Array,
  slot: number,
  v: {
    readonly x: number
    readonly y: number
    readonly rot: number
    readonly level: number
    readonly cols: number
    readonly rows: number
    readonly pivotX: number
    readonly pivotY: number
    readonly selected: boolean
    readonly opacity: number
    readonly tilt: number
    readonly impulse: number
  }
): void => {
  const b = (VESSEL_BASE + slot * 4) * 4
  scene[b] = v.x
  scene[b + 1] = v.y
  scene[b + 2] = v.rot
  scene[b + 3] = v.level
  scene[b + 4] = v.cols
  scene[b + 5] = v.rows
  scene[b + 6] = v.pivotX
  scene[b + 7] = v.pivotY
  scene[b + 8] = v.selected ? 1 : 0
  scene[b + 9] = v.opacity
  scene[b + 10] = v.tilt
  scene[b + 12] = 1
  scene[b + 13] = v.impulse
}

// A vessel `width` cells wide with `body` rows of straight wall. Its blood sits in `body` rows of `width - 2` cells
// plus the tapered row under them (`width - 4` cells, one in from each side): interior row 0 is the taper.
export type Vessel = { readonly width: number; readonly body: number }

export const CAP_ROWS = 3

export const FOOT_ROWS = 2

export const vesselRows = (v: Vessel): number => CAP_ROWS + v.body + FOOT_ROWS

export const interiorRows = (v: Vessel): number => v.body + 1

export const capLines = (v: Vessel): readonly string[] => [
  `.${"-".repeat(v.width - 2)}.`,
  `[${"|".repeat(v.width - 2)}]`,
  `'${"=".repeat(v.width - 2)}'`
]

export const glassLines = (v: Vessel): readonly string[] => [
  ...Array.from({ length: v.body }, () => `|${" ".repeat(v.width - 2)}|`),
  ` \\${" ".repeat(v.width - 4)}/ `,
  `  '${"-".repeat(v.width - 6)}'  `
]

// Whether interior cell (col, row) holds blood: the taper row is one cell narrower on each side.
export const inInterior = (v: Vessel, col: number, row: number): boolean =>
  row === 0 ? col >= 1 && col <= v.width - 4 : row < interiorRows(v) && col >= 0 && col < v.width - 2

// A stable hash in [0, 1) so the still frame and the levels are the same on the server and in every browser.
export const hash = (a: number, b = 0, c = 0): number => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453

  return s - Math.floor(s)
}

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t))

// The level a tube holds when it isn't the selected one: a little different per marker, always well below full.
export const restLevel = (id: MarkerId): number => 0.34 + 0.26 * hash(markerIndex(id) + 1, 7)

export const SELECTED_LEVEL = 0.86

export const levelFor = (id: MarkerId, selected: MarkerId): number => (id === selected ? SELECTED_LEVEL : restLevel(id))

// The still frame's glyph for an interior cell: the same shading the shader uses (bright under the surface, darker
// toward the foot, a partly filled surface cell), with time frozen. Returns the ramp index (0 is empty) and a heat in
// [0, 1] for the colour.
export const stillCell = (
  v: Vessel,
  col: number,
  row: number,
  level: number,
  selected: boolean,
  seed: number
): { readonly glyph: number; readonly heat: number } => {
  const rows = interiorRows(v)
  const surface = level * rows
  const fill = clamp01(surface - row)

  if (fill <= 0) return { glyph: 0, heat: 0 }
  const depth = clamp01((surface - row - 0.5) / Math.max(surface, 1))
  const n = hash(col + seed * 13, row)
  let lum = 0.88 + 0.3 * (n - 0.5) - 0.5 * depth + (selected ? 0.06 : -0.06)

  if (surface - row < 1.6) lum += 0.12
  lum = Math.max(lum, 0.46)

  if (fill < 1) lum = Math.min(lum, 0.12 + 0.8 * fill)
  lum = Math.min(1, Math.max(0.12, lum))

  return { glyph: Math.max(1, Math.round(lum * (RAMP.length - 1))), heat: lum }
}

// A pointer's sloshing strength in [0, 1] at `speed` CSS px/s: nothing up to `dead`, then rising steeply (squared) to
// full at `full` and staying there, so ordinary movement barely stirs the blood and a flick hits it as hard as ever.
export const flick = (speed: number, dead: number, full: number): number =>
  clamp01((Math.abs(speed) - dead) / (full - dead)) ** 2

// ---- The belt: a row of vessels moving left as the reel moves on ----

const ringIndex = (i: number): number => ((i % MARKERS.length) + MARKERS.length) % MARKERS.length

// The marker at belt position `at` (positions count markers without wrapping).
export const markerAt = (at: number): MarkerId => MARKERS[ringIndex(at)]?.id ?? MARKERS[0].id

// The shortest way round the marker list from one marker to another, as a signed number of steps.
export const ringStep = (from: MarkerId, to: MarkerId): number => {
  const d = ringIndex(markerIndex(to) - markerIndex(from))

  return d > MARKERS.length / 2 ? d - MARKERS.length : d
}

// The markers a settled belt of `count` vessels shows, left to right, with `selected` in slot `focus`.
export const beltMarkers = (count: number, selected: MarkerId, focus = 0): readonly MarkerId[] =>
  Array.from({ length: count }, (_, i) => markerAt(markerIndex(selected) - focus + i))

// A label longer than `max` splits at its last space that fits ("fasting insulin" → two lines); one word stays whole.
export const labelLines = (name: string, max: number): readonly string[] => {
  const space = name.lastIndexOf(" ", max)

  return name.length <= max || space < 0 ? [name] : [name.slice(0, space), name.slice(space + 1)]
}

// ---- The row of vials, as many as fit ----

// At the base type size (cell 6px); the row scales them by its font size against that (`scale`, VialRow.tsx).
export const VIAL = {
  width: 14,
  cell: 6,
  line: 12,
  slot: 106,
  labelHeight: 24,
  padTop: 8,
  labelMax: 9,
  most: 9
} as const

// As many as fit, at least one; at most VIAL.most, so a belt step's leaving vials still find GPU vessel slots, and
// fewer than the markers, so a belt never shows one twice.
export const vialCount = (width: number, scale = 1): number =>
  Math.min(VIAL.most, MARKERS.length - 1, Math.max(1, Math.floor(width / (VIAL.slot * scale))))

// Body rows that fit a row `height` CSS px tall.
export const vialBody = (height: number, scale = 1): number =>
  Math.max(
    3,
    Math.floor((height - (VIAL.padTop + VIAL.labelHeight + 4) * scale) / (VIAL.line * scale)) - CAP_ROWS - FOOT_ROWS
  )
