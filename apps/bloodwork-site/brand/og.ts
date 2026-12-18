// bloodwork.sh's social card: public/og.png, 1200×630, the page's Open Graph and Twitter image. An HTML card (the
// wordmark, the hero's headline for its default agent and marker, and a still rack of vials drawn by the rack's own
// layout code) rendered by Playwright's Chromium with the site's Plex subsets inlined. Usage: bun run og
//
// Sized for previews that shrink it to a few hundred pixels: the headline is the largest thing on it and nothing but
// the vial glyphs is smaller than 26px.

import { chromium } from "playwright"
import { agentById, markerById, type MarkerId } from "../src/content"
import { heatTone, type Tone } from "../src/rack/Ascii"
import {
  beltMarkers,
  capLines,
  glassLines,
  inInterior,
  interiorRows,
  labelLines,
  levelFor,
  RAMP,
  stillCell,
  type Vessel
} from "../src/rack/layout"
import { DEFAULT_SELECTION } from "../src/selection"

const dir = import.meta.dir

const SITE = `${dir}/..`

const OUT = `${SITE}/public/og.png`

const WIDTH = 1200

const HEIGHT = 630

// globals.css's palette.
const C = {
  void: "#0a0606",
  vein: "#2d2424",
  ash: "#998f90",
  bone: "#eee7dd",
  oxblood: "#370408",
  clot: "#760714",
  blood: "#df202e",
  arterial: "#ff4549"
}

// Ascii.tsx's tone classes as colours.
const TONE: Record<Tone, string> = {
  none: "transparent",
  glass: "rgb(153 143 144 / 0.6)",
  on: C.arterial,
  label: C.ash,
  labelOn: C.bone,
  oxblood: C.oxblood,
  clot: C.clot,
  blood: C.blood,
  arterial: C.arterial
}

const font = async (file: string, family: string, weight: number) => {
  const data = Buffer.from(await Bun.file(`${SITE}/src/fonts/${file}`).arrayBuffer()).toString("base64")

  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2")}`
}

const faces = (
  await Promise.all([
    font("IBMPlexSans-Medium-Basic.woff2", "IBM Plex Sans", 500),
    font("IBMPlexSans-Regular-Basic.woff2", "IBM Plex Sans", 400),
    font("IBMPlexMono-Regular-Basic.woff2", "IBM Plex Mono", 400)
  ])
).join("")

const wordmark = await Bun.file(`${SITE}/public/brand/wordmark.svg`).text()

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

// ── The rack: a still frame of the belt, the selected marker first, as the hero shows it on load ──

const VESSEL: Vessel = { width: 14, body: 16 }

const span = (text: string, tone: Tone) => `<span style="color:${TONE[tone]}">${escapeHtml(text)}</span>`

// glassLines' body rows are interior rows body..1 from the top, then the taper (interior row 0), then the foot.
const vial = (marker: MarkerId, slot: number) => {
  const selected = marker === DEFAULT_SELECTION.marker
  const glassTone: Tone = selected ? "on" : "glass"
  const rows = interiorRows(VESSEL)
  const level = Math.round(levelFor(marker, DEFAULT_SELECTION.marker) * rows) / rows
  const full = Math.round(level * rows)
  const cap = capLines(VESSEL).map((line) => span(line, glassTone))

  const glass = glassLines(VESSEL).map((line, i) => {
    const row = VESSEL.body - i

    if (row < 0) return span(line, glassTone)

    const blood = [...line.slice(1, -1)].map((ch, c) => {
      if (!inInterior(VESSEL, c, row)) return span(ch, glassTone)

      if (row >= full) return span(ch, "none")
      const cell = stillCell(VESSEL, c, row, level, selected, slot)

      return span(RAMP.charAt(cell.glyph), heatTone(cell.heat))
    })

    return span(line.charAt(0), glassTone) + blood.join("") + span(line.charAt(line.length - 1), glassTone)
  })

  const label = labelLines(markerById(marker).name, 9)
    .map((line) => span(line, selected ? "labelOn" : "label"))
    .join("<br>")

  return `<div class="vial"><pre>${[...cap, ...glass].join("\n")}</pre><div class="label">${label}</div></div>`
}

const rack = beltMarkers(3, DEFAULT_SELECTION.marker)
  .map((marker, slot) => vial(marker, slot))
  .join("")

// ── The card ──

const agent = agentById(DEFAULT_SELECTION.agent).name

const marker = markerById(DEFAULT_SELECTION.marker).name

const reel = (text: string) => `<span class="reel"><i>[</i>${escapeHtml(text)}<i>]</i></span>`

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${faces}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${WIDTH}px;height:${HEIGHT}px;background:${C.void};color:${C.bone};overflow:hidden}
body{position:relative;font-family:"IBM Plex Sans";-webkit-font-smoothing:antialiased}
.wordmark{position:absolute;left:64px;top:56px;width:300px}
.wordmark svg{display:block;width:100%;height:auto}
h1{position:absolute;left:64px;top:150px;font-weight:500;font-size:80px;line-height:1.3;letter-spacing:-0.02em;white-space:nowrap}
.reel{border:2px solid ${C.blood};padding:0 10px}
.reel i{font-style:normal;color:${C.ash};font-weight:400}
.sub{position:absolute;left:64px;bottom:52px;font-size:28px;line-height:1.35;color:${C.ash}}
.rack{position:absolute;right:56px;top:72px;display:flex;gap:22px;padding:24px 22px 18px;border:1px solid ${C.vein}}
.vial{display:flex;flex-direction:column;align-items:center}
pre{font-family:"IBM Plex Mono";font-size:17px;line-height:1.2}
.label{margin-top:10px;font-family:"IBM Plex Mono";font-size:17px;line-height:1.2;text-align:center}
</style></head><body>
<div class="wordmark">${wordmark}</div>
<h1>hey ${reel(agent)},<br>let’s test my<br>${reel(marker)}.</h1>
<p class="sub">Quest &amp; Labcorp blood tests<br>your agent orders and pays for.</p>
<div class="rack">${rack}</div>
</body></html>`

const browser = await chromium.launch()

try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 })
  await page.setContent(html, { waitUntil: "load" })
  await page.evaluate(() => document.fonts.ready)

  const missing = await page.evaluate(() =>
    ['500 80px "IBM Plex Sans"', '400 28px "IBM Plex Sans"', '400 17px "IBM Plex Mono"'].filter(
      (f) => !document.fonts.check(f)
    )
  )

  if (missing.length) throw new Error(`fonts not loaded: ${missing.join(", ")}`)

  // Nothing may spill off the card.
  const overflow = await page.evaluate(
    ([w, h]) =>
      [...document.body.children]
        .filter((el) => {
          const r = el.getBoundingClientRect()

          return r.left < 0 || r.top < 0 || r.right > (w ?? 0) || r.bottom > (h ?? 0)
        })
        .map((el) => el.className || el.tagName),
    [WIDTH, HEIGHT]
  )

  if (overflow.length) throw new Error(`off the card: ${overflow.join(", ")}`)
  await page.screenshot({ path: OUT, type: "png" })
} finally {
  await browser.close()
}

const size = Bun.file(OUT).size

if (size > 300_000) throw new Error(`public/og.png is ${size} bytes, over the 300 KB budget`)

console.log(`og: public/og.png, ${WIDTH}×${HEIGHT}, ${Math.round(size / 1024)} KB`)
