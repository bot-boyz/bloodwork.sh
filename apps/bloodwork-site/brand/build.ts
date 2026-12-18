// bloodwork.sh brand kit: the mark `./` and the wordmark `bloodwork.sh`, both from the one blood drop below, as
// outlined SVGs (text through opentype.js, so no font is needed to show them) plus the favicon set. Usage: bun run brand
//
// public/brand/mark.svg          the mark: bone slash, blood drop, on a void square
// public/brand/mark-512.png      the same, raster
// public/brand/wordmark.svg      `bloodwork.sh` in bone, the `.` a blood drop; transparent, for the void page
// public/favicon.svg             the mark, tuned for 16px
// public/favicon.ico             16, 32 and 48 px
// public/apple-touch-icon.png    180 px

import { mkdirSync, rmSync } from "node:fs"
import { Resvg } from "@resvg/resvg-js"
import opentype from "opentype.js"

const dir = import.meta.dir

const PUBLIC = `${dir}/../public`

const OUT = `${PUBLIC}/brand`

rmSync(OUT, { recursive: true, force: true })

mkdirSync(OUT, { recursive: true })

const C = { void: "#0a0606", bone: "#eee7dd", blood: "#df202e" }

// The drop: a teardrop, point up, `w` wide and `h` tall, its point at (cx, top). The round bottom is a circle of
// radius w/2; the sides leave the point slightly convex and meet the circle on its tangents, so the outline has no
// kink. Few, simple segments, so it stays a clean shape at 16px. The tangent from the point meets the circle at angle
// `a` from straight up; each side is one quadratic, its control on the tangent line's normal.
const drop = (cx: number, top: number, w: number, h: number) => {
  const r = w / 2
  const d = h - r
  const a = Math.acos(r / d)
  const tx = r * Math.sin(a)
  const ty = top + d - r * Math.cos(a)
  const bow = r * 0.18
  const mx = tx / 2
  const my = (top + ty) / 2
  const len = Math.hypot(tx, ty - top)
  const nx = (ty - top) / len
  const ny = -tx / len
  const f = (n: number) => n.toFixed(3)

  return [
    `M${f(cx)},${f(top)}`,
    `Q${f(cx + mx + nx * bow)},${f(my + ny * bow)} ${f(cx + tx)},${f(ty)}`,
    `A${f(r)},${f(r)} 0 1 1 ${f(cx - tx)},${f(ty)}`,
    `Q${f(cx - mx - nx * bow)},${f(my + ny * bow)} ${f(cx)},${f(top)}`,
    "Z"
  ].join("")
}

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" width="${Math.round(w)}" height="${Math.round(h)}" role="img"><title>bloodwork.sh</title>${body}</svg>\n`

const png = (s: string, w: number) =>
  new Resvg(s, { fitTo: { mode: "width", value: w }, font: { loadSystemFonts: false } }).render().asPng()

// ── The mark: `./` on a 32-unit square ──────────────────────────────────
// Two shapes on the void field: the drop on the baseline, then the slash leaning over it. Whole and half units, so at
// 16px the slash's edges and the drop's bottom land near pixel lines.
const markBody = (radius: number) => {
  const baseline = 26
  const slash = { bottomLeft: 15, topRight: 26, top: 6, thick: 4.6 }
  const slashPath = `M${slash.bottomLeft},${baseline}L${slash.bottomLeft + slash.thick},${baseline}L${slash.topRight},${slash.top}L${slash.topRight - slash.thick},${slash.top}Z`

  return `<rect width="32" height="32" rx="${radius}" fill="${C.void}"/><path d="${drop(9.5, baseline - 14, 9, 14)}" fill="${C.blood}"/><path d="${slashPath}" fill="${C.bone}"/>`
}

const mark = svg(32, 32, markBody(6))

const favicon = svg(32, 32, markBody(5))

await Bun.write(`${OUT}/mark.svg`, mark)

await Bun.write(`${OUT}/mark-512.png`, png(mark, 512))

await Bun.write(`${PUBLIC}/favicon.svg`, favicon)

// iOS rounds the icon itself, so the touch icon's field is square.
await Bun.write(`${PUBLIC}/apple-touch-icon.png`, png(svg(32, 32, markBody(0)), 180))

// ICO with embedded PNGs at 16, 32 and 48.
const sizes = [16, 32, 48]

const icoImgs = sizes.map((s) => png(favicon, s))

const head = Buffer.alloc(6 + 16 * icoImgs.length)

head.writeUInt16LE(0, 0)

head.writeUInt16LE(1, 2)

head.writeUInt16LE(icoImgs.length, 4)

let offset = head.length

icoImgs.forEach((img, i) => {
  const e = 6 + 16 * i
  head.writeUInt8(sizes[i]!, e)
  head.writeUInt8(sizes[i]!, e + 1)
  head.writeUInt16LE(1, e + 4)
  head.writeUInt16LE(32, e + 6)
  head.writeUInt32LE(img.length, e + 8)
  head.writeUInt32LE(offset, e + 12)
  offset += img.length
})

await Bun.write(`${PUBLIC}/favicon.ico`, Buffer.concat([head, ...icoImgs]))

// ── The wordmark: `bloodwork` + drop + `sh` in Plex Sans Medium ─────────
const font = opentype.loadSync(`${dir}/fonts/IBMPlexSans-Medium.woff`)

const SIZE = 100

const scale = SIZE / font.unitsPerEm

const xHeight = font.tables.os2!.sxHeight * scale

// No letter in `bloodwork.sh` descends, so the box runs from the ascenders' tops to the round letters' overshoot
// below the baseline.
const boxOf = (chars: string) => [...chars].map((c) => font.charToGlyph(c).getBoundingBox())

const ascent = Math.max(...boxOf("bdhkl").map((b) => b.y2)) * scale

const overshoot = Math.max(...boxOf("os").map((b) => -b.y1)) * scale

// Lays out a run glyph by glyph with kerning; returns its path data and advance.
const run = (text: string, x: number, baseline: number) => {
  const glyphs = font.stringToGlyphs(text)
  let cx = x
  let d = ""
  glyphs.forEach((g, i) => {
    d += g.getPath(cx, baseline, SIZE).toPathData(2)
    cx += (g.advanceWidth ?? 0) * scale + (i < glyphs.length - 1 ? font.getKerningValue(g, glyphs[i + 1]!) * scale : 0)
  })

  return { d, width: cx - x }
}

const baseline = ascent

// The box is the ink: the first and last letters' side bearings are trimmed.
const [first, last] = [boxOf("b")[0]!, boxOf("h")[0]!]

const lead = -first.x1 * scale

const trail = ((font.charToGlyph("h").advanceWidth ?? 0) - last.x2) * scale

const head1 = run("bloodwork", lead, baseline)

// The drop takes the period's place: as tall as most of the x-height, standing on the baseline, with the period's
// side bearings around it so `k.sh` keeps its rhythm.
const period = font.charToGlyph(".")

const periodBox = period.getBoundingBox()

const bearingLeft = periodBox.x1 * scale

const bearingRight = ((period.advanceWidth ?? 0) - periodBox.x2) * scale

const dropH = xHeight * 0.66

const dropW = dropH * 0.66

const dropX = lead + head1.width + bearingLeft + dropW / 2

const tail = run("sh", lead + head1.width + bearingLeft + dropW + bearingRight, baseline)

const wordW = lead + head1.width + bearingLeft + dropW + bearingRight + tail.width - trail

await Bun.write(
  `${OUT}/wordmark.svg`,
  svg(
    wordW,
    ascent + overshoot,
    `<path d="${head1.d}${tail.d}" fill="${C.bone}"/><path d="${drop(dropX, baseline - dropH, dropW, dropH)}" fill="${C.blood}"/>`
  )
)

console.log(`brand: wrote ${OUT}, favicon.svg, favicon.ico, apple-touch-icon.png`)
