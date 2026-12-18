// The e2e for bloodwork.sh's site (apps/bloodwork-site, a TanStack Start app). It builds the site standalone (the
// client build with its prerendered pages, and apps/bloodwork's Worker around Start's handler) and serves it with
// `vite preview` on :8725: the built Worker in workerd over the built assets and their _headers, as on Cloudflare.
//
// Each `check` names what it asserts. In order: the homepage (screenshots at desktop, phone and reduced motion, the
// rack's renderer, the marker reel's belts, the setup prompt and its wave, Pirsch's events, the console), markdown
// twins and negotiation, the 404 pages, llms.txt and its siblings, the catalog (test, panel, lab, hub and pricing
// pages, /pricing.csv, the AI Catalog and the MCP server card), the comparisons and articles, every cited source
// resolving, and the calculators. JSON-LD is checked against each page's visible text.
//
// Writes .e2e/<timestamp>/bloodwork-site/: summary.md, the screenshots and the generated files (pricing.csv, the
// server card, each page type's JSON-LD).
//
//   bun e2e/bloodwork-site.ts
import "./local.ts"
import { spawnSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { type Browser, type BrowserContextOptions, chromium, type Page } from "playwright"
import { negotiate } from "../apps/bloodwork-site/negotiate"
import {
  ABOUT_PAGE,
  AI_CATALOG,
  ARTICLE_PAGES,
  CATALOG_PAGES,
  COMPARISON_PAGES,
  GUIDE_PAGES,
  HUB_PAGES,
  LAB_PAGES,
  ORIGIN,
  PAGES,
  PRICING_CSV,
  PRICING_PAGE,
  PUBLIC_PAGES,
  TOOL_PAGES,
  TOOLS_INDEX
} from "../apps/bloodwork-site/pages"
import {
  AGENTS,
  markerById,
  type MarkerId,
  markerIndex,
  MARKERS,
  MCP_URL,
  SANDBOX_NOTICE,
  SETUP_PROMPT
} from "../apps/bloodwork-site/src/content"
import { COMPARISON_PAGES_DATA } from "../apps/bloodwork-site/src/guides/compare"
import { SOURCES } from "../apps/bloodwork-site/src/guides/sources"
import {
  CATALOG,
  INDEX_PAGES_DATA,
  LAB_NAMES,
  money,
  priceText,
  spread,
  TEST_PAGES_DATA
} from "../apps/bloodwork-site/src/labTests/catalog"
import { ENTRIES, pathOf } from "../apps/bloodwork-site/src/labTests/list"
import { markersOf } from "../apps/bloodwork-site/src/labTests/markers"
import { RETEST } from "../apps/bloodwork-site/src/labTests/retest"
import type { Lab } from "../apps/bloodwork-site/src/labTests/snapshot"
import { beltMarkers, vialCount } from "../apps/bloodwork-site/src/rack/layout"
import { fib4, homaIr, lipids, phenoAge } from "../apps/bloodwork-site/src/tools/calc"
import { TOOLS } from "../apps/bloodwork-site/src/tools/list"
import { spawnOwned } from "./owned.ts"

const SITE = new URL("../apps/bloodwork-site/", import.meta.url).pathname

const DIST = `${SITE}dist/client`

const OUT = resolve(`.e2e/${new Date().toISOString().replace(/[:.]/g, "-")}/bloodwork-site`)

const PREVIEW = "http://localhost:8725"

const BIT = "bloodwork? sure hope it does haha"

// The hero's heading with the reels on their first items, as its text and its markdown twin read it.
const HEADLINE = "hey Claude, let’s test my ApoB."

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }
} satisfies Record<string, BrowserContextOptions>

const BROWSER_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8"

const results: Array<{ name: string; ok: boolean; detail: string; shots: Array<string> }> = []

const notes: Array<string> = []

const check = async (name: string, run: (shots: Array<string>) => Promise<string | undefined>) => {
  const shots: Array<string> = []

  try {
    results.push({ name, ok: true, detail: (await run(shots)) ?? "", shots })
    console.log(`✓ ${name}`)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    results.push({ name, ok: false, detail, shots })
    console.log(`✗ ${name} — ${detail}`)
  }
}

const expect = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

await mkdir(OUT, { recursive: true })

// ── build and serve ───────────────────────────────────────────────────────────

// Built with a Pirsch code, so the pages load pa.js; the browser checks stand a recorder in for it (`open`).
const PIRSCH_CODE = "e2eCode"

// The site's standalone build: Start's client build with its prerendered pages, and the Worker (apps/bloodwork's
// src/index.ts, which wraps Start's handler), as alchemy would deploy them.
const build = spawnSync("bun", ["run", "build"], {
  cwd: SITE,
  encoding: "utf8",
  env: { ...process.env, VITE_PIRSCH_CODE: PIRSCH_CODE }
})

await writeFile(`${OUT}/build.log`, `${build.stdout}\n${build.stderr}`)

if (build.status !== 0) {
  console.error(build.stdout, build.stderr)
  throw new Error("bun run build failed (see build.log)")
}

// The built Worker in workerd over the built assets (with their _headers), as on Cloudflare: `vite preview`.
const preview = spawnOwned("bun", ["run", "preview"], { cwd: SITE, stdio: "ignore" })

const waitFor = async (url: string) => {
  for (let tries = 0; tries < 100; tries++) {
    const ok = await fetch(url).then(
      (response) => response.ok,
      () => false
    )

    if (ok) return
    await Bun.sleep(100)
  }

  throw new Error(`${url} never answered`)
}

await waitFor(PREVIEW)

// ── browser helpers ───────────────────────────────────────────────────────────

// `logs` holds each console.log's first argument, the format string (ConsoleMessage.text() appends the %c styles).
type Loaded = { page: Page; errors: Array<string>; logs: Array<Promise<unknown>> }

// pa.js, stood in for by a recorder of the page's events (the real one ignores localhost).
const PA_JS = `window.pirsch = (name, options) => {
  (window.__pirsch ||= []).push({ name, meta: (options && options.meta) || {} })
  return Promise.resolve()
}`

type PirschEvent = { name: string; meta: Record<string, string> }

declare global {
  interface Window {
    __pirsch?: Array<PirschEvent>
    pirsch?: unknown
  }
}

const pirschEvents = (page: Page) => page.evaluate(() => window.__pirsch ?? [])

const open = async (browser: Browser, options: BrowserContextOptions, path = "/"): Promise<Loaded> => {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const errors: Array<string> = []
  const logs: Array<Promise<unknown>> = []
  await page.route("https://api.pirsch.io/pa.js", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: PA_JS })
  )
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())

    if (message.type() === "log") logs.push(message.args()[0]?.jsonValue() ?? Promise.resolve(""))
  })
  page.on("response", (response) => response.status() >= 400 && errors.push(`${response.url()}: ${response.status()}`))
  await page.goto(PREVIEW + path, { waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)

  return { page, errors, logs }
}

// The mdxcn figures fade in when scrolled into view, so a full-page shot scrolls the page through first.
const scrollThrough = async (page: Page) => {
  const height = await page.evaluate(() => document.documentElement.scrollHeight)

  for (let y = 0; y < height; y += 400) {
    await page.mouse.wheel(0, 400)
    await page.waitForTimeout(60)
  }

  await page.waitForTimeout(400)
  await page.evaluate(() => window.scrollTo(0, 0))
}

const shoot = async (page: Page, file: string, shots: Array<string>, fullPage = false) => {
  if (fullPage) await scrollThrough(page)
  await page.screenshot({ path: `${OUT}/${file}`, fullPage })
  shots.push(file)
}

// The rack's data-renderer. The rack decides after a WebGPU adapter request, so it's read a moment past load.
const renderer = async (page: Page): Promise<string> => {
  const rack = page.locator("[data-rack]").first()
  expect((await rack.count()) > 0, "no [data-rack]")
  await page.waitForTimeout(1500)
  const value = await rack.getAttribute("data-renderer")
  expect(value, "[data-rack] has no data-renderer")

  return value!
}

const levels = (page: Page) =>
  page.$$eval("[data-vial-row] [data-vial]", (vials) => vials.map((vial) => Number(vial.getAttribute("data-level"))))

const MARKER_REEL = (page: Page) => page.getByRole("listbox", { name: /^marker$/i })

// Picks a marker in the reel by its option (as a screen reader would), which also pauses the reel's auto-advance.
const chooseMarker = (page: Page, id: MarkerId) =>
  MARKER_REEL(page)
    .getByRole("option", { name: markerById(id).name, exact: true })
    .first()
    .dispatchEvent("click")

const selectedMarker = async (page: Page): Promise<MarkerId> => {
  const name = await MARKER_REEL(page)
    .locator('[role="option"][aria-selected="true"]')
    .first()
    .getAttribute("aria-label")

  return MARKERS.find((marker) => marker.name === name)?.id ?? MARKERS[0].id
}

// The markers a belt shows, left to right by where the vessels stand, once it has finished moving to `lit` (the
// marker lights up only after the last vessel has entered) and nothing is arriving or leaving.
const belt = async (page: Page, root: string, lit: MarkerId): Promise<MarkerId[]> => {
  for (let tries = 0; tries < 100; tries++) {
    const shown = await page.$eval(root, (box) => ({
      lit: box.getAttribute("data-lit"),
      vials: Array.from(box.querySelectorAll("[data-vial]"), (el) => ({
        marker: el.getAttribute("data-vial") ?? "",
        state: el.getAttribute("data-state"),
        x: el.getBoundingClientRect().left
      }))
    }))

    if (shown.lit === lit && shown.vials.every((v) => v.state === "idle"))
      return shown.vials
        .sort((a, b) => a.x - b.x)
        .map((v) => MARKERS.find((marker) => marker.id === v.marker)?.id ?? MARKERS[0].id)
    await page.waitForTimeout(100)
  }

  throw new Error(`${root}: never settled on ${lit}`)
}

type Frame = {
  t: number
  lit: string
  width: number
  vials: Array<{ marker: string; state: string; x: number; level: number }>
}

// Every animation frame for `ms`: the lit marker and each shown vessel's marker, state, x in the box and level.
const sampleBelt = (page: Page, root: string, ms: number): Promise<Array<Frame>> =>
  page.evaluate(
    ([root, ms]) =>
      new Promise<Array<Frame>>((done) => {
        const frames: Array<Frame> = []
        const end = performance.now() + ms

        const tick = () => {
          const box = document.querySelector<HTMLElement>(root)!
          const left = box.getBoundingClientRect().left

          frames.push({
            t: performance.now(),
            lit: box.dataset.lit ?? "",
            width: box.clientWidth,
            vials: Array.from(box.querySelectorAll<HTMLElement>("[data-vial]"))
              .filter((el) => el.style.transform !== "")
              .map((el) => ({
                marker: el.dataset.vial ?? "",
                state: el.dataset.state ?? "",
                x: el.getBoundingClientRect().left - left,
                level: Number(el.dataset.level)
              }))
          })

          if (performance.now() < end) requestAnimationFrame(tick)
          else done(frames)
        }

        requestAnimationFrame(tick)
      }),
    [root, ms] as const
  )

// A belt's steps run in order: the leaving vessel drains first, then a new one rides in from outside the box's edge
// (as the leaving one rides off the other), the slot spacing never changes (no squeezing), and only `lit` lights up
// and fills, after the last vessel has entered. Returns the steps seen.
const checkPhases = (frames: Array<Frame>, count: number, from: MarkerId, lit: MarkerId): number => {
  const slot = frames[0]!.width / count
  let steps = 0
  let wasLeaving = false
  let wasArriving = false
  let exitStarted = Number.NEGATIVE_INFINITY

  for (const frame of frames) {
    const leaving = frame.vials.some((v) => v.state === "leaving")
    const arriving = frame.vials.some((v) => v.state === "arriving")
    const xs = frame.vials.map((v) => v.x).sort((a, b) => a - b)

    for (let i = 1; i < xs.length; i++) {
      const gap = xs[i]! - xs[i - 1]!
      expect(Math.abs(gap - slot) <= 2, `t=${frame.t.toFixed(0)}: vessels ${gap.toFixed(1)}px apart, slots ${slot}`)
    }

    if (leaving && !wasLeaving) {
      steps += 1
      exitStarted = frame.t
    }

    if (arriving && !wasArriving) {
      expect(
        frame.t - exitStarted >= 150,
        `t=${frame.t.toFixed(0)}: entered ${(frame.t - exitStarted).toFixed(0)}ms after an exit began`
      )
      const entering = frame.vials.find((v) => v.state === "arriving")!
      expect(
        entering.x < 0 || entering.x >= frame.width - 1,
        `t=${frame.t.toFixed(0)}: ${entering.marker} entered at x=${entering.x.toFixed(1)}, inside the box`
      )
    }

    wasLeaving = leaving
    wasArriving = arriving
  }

  const lastEntering = frames.findLastIndex((f) => f.vials.some((v) => v.state === "arriving"))
  const lits = [...new Set(frames.map((f) => f.lit))]
  expect(
    lits.every((m) => m === from || m === lit),
    `lit along the way: ${lits.join(", ")}`
  )
  const firstLit = frames.findIndex((f) => f.lit === lit)
  expect(firstLit > lastEntering, `${lit} lit at frame ${firstLit}, before the last entrance ended (${lastEntering})`)
  const fills = frames.findIndex((f) => f.vials.some((v) => v.marker === lit && v.level > 0.75))
  expect(fills > lastEntering, `${lit} filled at frame ${fills}, before the last entrance ended (${lastEntering})`)
  expect(frames.at(-1)!.lit === lit, `ended lit on ${frames.at(-1)!.lit}, not ${lit}`)

  return steps
}

// ── checks ────────────────────────────────────────────────────────────────────

const [plain, webgpu] = await Promise.all([
  chromium.launch(),
  chromium.launch({
    args: [
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader"
    ]
  })
])

const errorsSeen: Array<string> = []

try {
  for (const [device, options] of Object.entries(VIEWPORTS))
    for (const reduced of [false, true]) {
      const label = `${device}${reduced ? " reduced motion" : ""}`

      await check(`screenshots: ${label}`, async (shots) => {
        const { page, errors } = await open(plain, { ...options, ...(reduced ? { reducedMotion: "reduce" } : {}) })
        const slug = `${device}${reduced ? "-reduced" : ""}`
        await page.waitForTimeout(600)
        await shoot(page, `${slug}.png`, shots)
        await shoot(page, `${slug}-full.png`, shots, true)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        errorsSeen.push(...errors.map((error) => `${label}: ${error}`))
        await page.context().close()
        expect(overflow <= 0, `scrolls sideways by ${overflow}px`)

        return undefined
      })
    }

  await check("rack renderer without WebGPU flags is still", async (shots) => {
    const { page, errors } = await open(plain, VIEWPORTS.desktop)
    const value = await renderer(page)
    notes.push(`renderer without WebGPU flags: \`${value}\``)
    await shoot(page, "renderer-plain.png", shots)
    errorsSeen.push(...errors)
    await page.context().close()
    expect(value === "still", `data-renderer="${value}"`)

    return `data-renderer="${value}"`
  })

  await check("rack renderer with WebGPU flags (recorded)", async (shots) => {
    const { page } = await open(webgpu, VIEWPORTS.desktop)

    const adapter = await page.evaluate(async () => {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu

      return gpu ? (await gpu.requestAdapter()) !== null : false
    })

    const value = await renderer(page)
    notes.push(`renderer with WebGPU flags: \`${value}\` (adapter ${adapter ? "available" : "unavailable"})`)
    await shoot(page, "renderer-webgpu.png", shots)
    await page.context().close()

    return `data-renderer="${value}", adapter ${adapter ? "available" : "unavailable"}`
  })

  await check(
    "the desktop rack starts at the top of hey, 8em of the headline tall, reaching into the copy behind a scrim, at the larger type",
    async (shots) => {
      const seen: Array<string> = []

      for (const width of [1024, 1280, 1440, 1920]) {
        const { page } = await open(plain, { viewport: { width, height: 1000 } })
        await page.waitForTimeout(400)

        const m = await page.evaluate(() => {
          const h1 = document.getElementById("hero-title")!
          const style = getComputedStyle(h1)
          const size = Number.parseFloat(style.fontSize)
          const ctx = document.createElement("canvas").getContext("2d")!
          ctx.font = `${style.fontWeight} ${size}px "IBM Plex Sans"`
          const h = ctx.measureText("h")
          const content = h.fontBoundingBoxAscent + h.fontBoundingBoxDescent
          const baseline = h1.getBoundingClientRect().top + (size * 1.5 - content) / 2 + h.fontBoundingBoxAscent
          const rack = document.querySelector("[data-rack]")!.getBoundingClientRect()

          return {
            hey: baseline - h.actualBoundingBoxAscent,
            headline: size,
            copyRight: h1.parentElement!.getBoundingClientRect().right,
            top: rack.top,
            bottom: rack.bottom,
            left: rack.left,
            width: rack.width,
            font: Number.parseFloat(getComputedStyle(document.querySelector("[data-vial-row]")!).fontSize),
            vessels: document.querySelectorAll("[data-vial-row] [data-vial]").length,
            grid: document.querySelector("[data-grid]") !== null,
            scrim: getComputedStyle(document.querySelector("[data-scrim]")!).display
          }
        })

        await shoot(page, `rack-${width}.png`, shots)
        await page.context().close()
        expect(Math.abs(m.top - m.hey) <= 1.5, `${width}: rack top ${m.top} vs top of hey ${m.hey}`)
        expect(Math.abs(m.bottom - m.top - m.headline * 8) <= 1.5, `${width}: rack ${m.bottom - m.top}px tall`)
        expect(m.left < m.copyRight && m.scrim === "block", `${width}: rack left ${m.left}, copy ends ${m.copyRight}`)
        expect(m.font === 16, `${width}: vials at ${m.font}px`)
        expect(m.vessels === vialCount(m.width, 16 / 10), `${width}: ${m.vessels} vials in ${m.width}px`)
        expect(!m.grid, `${width}: a grid is drawn`)
        seen.push(`${width}: ${m.vessels} vials, ${(m.bottom - m.top).toFixed(0)}px tall`)
      }

      return seen.join(", ")
    }
  )

  await check("below lg the vials are a band under the setup prompt, as wide as the copy, with no scrim", async () => {
    const seen: Array<string> = []

    for (const width of [390, 780, 1000]) {
      const { page } = await open(plain, { ...VIEWPORTS.phone, viewport: { width, height: 874 } })
      await page.waitForTimeout(400)

      const m = await page.evaluate(() => {
        const h1 = document.getElementById("hero-title")!.getBoundingClientRect()
        const rack = document.querySelector("[data-rack]")!.getBoundingClientRect()

        return {
          h1: [h1.left, h1.right],
          setup: document.querySelector("#setup")!.getBoundingClientRect().bottom,
          rack: [rack.left, rack.right, rack.top, rack.width],
          vessels: document.querySelectorAll("[data-vial-row] [data-vial]").length,
          scrim: getComputedStyle(document.querySelector("[data-scrim]")!).display
        }
      })

      await page.context().close()
      expect(
        Math.abs(m.rack[0]! - m.h1[0]!) <= 1 && Math.abs(m.rack[1]! - m.h1[1]!) <= 1 && m.rack[2]! > m.setup,
        `${width}: ${JSON.stringify(m)}`
      )
      expect(m.vessels === vialCount(m.rack[3]!) && m.vessels >= 1, `${width}: ${m.vessels} vials in ${m.rack[3]}px`)
      expect(m.scrim === "none", `${width}: scrim ${m.scrim}`)
      seen.push(`${width}: ${m.vessels} vials`)
    }

    return seen.join(", ")
  })

  // The first screen: the setup prompt's frame and its install line are on screen without scrolling on a 16-inch
  // MacBook Pro, an iPad and an iPhone, the headline is three lines with the longest agent and marker in the reels, and
  // the phone's sticky copy bar stays away until every setup prompt is off screen.
  await check("the setup prompt is above the fold, the headline three lines", async (shots) => {
    const seen: Array<string> = []

    for (const [width, height] of [
      [1728, 1117],
      [820, 1180],
      [390, 844]
    ] as const) {
      const phone = width < 640

      const { page } = await open(
        plain,
        phone ? { ...VIEWPORTS.phone, viewport: { width, height } } : { viewport: { width, height } }
      )

      await page.waitForTimeout(400)

      const fold = await page.evaluate(
        () => document.querySelector("#setup [data-client]")!.getBoundingClientRect().bottom
      )

      const name = `fold-${width}x${height}.png`
      await shoot(page, name, shots)
      expect(fold <= height, `${width}x${height}: the install line ends at ${fold}`)

      for (const [label, names] of [
        ["Agent", AGENTS],
        ["Marker", MARKERS]
      ] as const) {
        const longest = names.reduce((best, n, i) => (n.name.length > names[best]!.name.length ? i : best), 0)
        await page.locator(`#hero-title [role=listbox][aria-label=${label}]`).focus()
        await page.keyboard.press("Home")

        for (let i = 0; i < longest; i++) await page.keyboard.press("ArrowDown")
      }

      await page.waitForTimeout(600)

      const lines = await page.evaluate(() => {
        const h1 = document.getElementById("hero-title")!

        return Math.round(h1.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(h1).lineHeight))
      })

      await page.context().close()
      expect(lines === 3, `${width}x${height}: the headline ran to ${lines} lines`)
      seen.push(`${width}x${height}: ${fold.toFixed(0)}px`)
    }

    return seen.join(", ")
  })

  await check("the phone's sticky copy bar waits until no setup prompt is on screen", async (shots) => {
    const { page } = await open(plain, VIEWPORTS.phone)
    const bar = page.locator("[data-sticky-copy-bar]")
    await page.waitForTimeout(400)
    const first = await bar.getAttribute("data-sticky-copy-bar")
    await page.evaluate(() =>
      window.scrollTo(0, document.querySelector("#setup")!.getBoundingClientRect().bottom + 400)
    )
    await page.waitForTimeout(400)
    const past = await bar.getAttribute("data-sticky-copy-bar")
    await shoot(page, "sticky-shown-phone.png", shots)
    await page.locator("#setup").scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    const back = await bar.getAttribute("data-sticky-copy-bar")
    await page.context().close()

    expect(first === "hidden", `on the first screen the bar is ${first}`)
    expect(past === "shown", `past the prompt the bar is ${past}`)
    expect(back === "hidden", `back at the prompt the bar is ${back}`)

    return `${first} → ${past} → ${back}`
  })

  await check(
    "How it works: text beside its figure from md up, stacked on a phone, step 1 the setup prompt",
    async () => {
      const seen: Array<string> = []

      for (const [width, columns] of [
        [1440, 2],
        [768, 2],
        [390, 1]
      ] as const) {
        const { page } = await open(plain, width === 390 ? VIEWPORTS.phone : { viewport: { width, height: 900 } })

        const m = await page.evaluate(() => ({
          rows: [...document.querySelectorAll("[data-steps] > li")].map((li) => {
            const [text, figure] = [...li.children].map((child) => child.getBoundingClientRect())

            return figure!.left >= text!.right ? 2 : figure!.top >= text!.bottom ? 1 : 0
          }),
          prompts: document.querySelectorAll("#how-it-works [data-prompt]").length,
          firstPrompt: document.querySelectorAll('#how-it-works [data-step="connect"] [data-prompt]').length,
          overflow: document.documentElement.scrollWidth - window.innerWidth
        }))

        await page.context().close()
        expect(m.rows.length === 6 && m.rows.every((row) => row === columns), `${width}: rows ${m.rows}`)
        expect(m.prompts === 1 && m.firstPrompt === 1, `${width}: ${m.prompts} prompts, ${m.firstPrompt} in step 1`)
        expect(m.overflow <= 0, `${width}: ${m.overflow}px horizontal overflow`)
        seen.push(`${width}: ${columns} column${columns === 2 ? "s" : ""}`)
      }

      return seen.join(", ")
    }
  )

  // On desktop (the larger type) the reel's marker sits in the second slot, clear of the copy's scrim. One step moves
  // the belt left a slot; a long jump runs a row's worth of steps (at most) and ends on the belt a settled page shows.
  for (const [device, root] of [
    ["desktop", "[data-vial-row]"],
    ["phone", "[data-vial-row]"]
  ] as const)
    await check(`the ${device} belt moves left with the marker reel`, async (shots) => {
      const { page } = await open(plain, VIEWPORTS[device])
      const start = await selectedMarker(page)
      await chooseMarker(page, start)
      const before = await belt(page, root, start)
      const focus = device === "desktop" ? 1 : 0
      expect(before.indexOf(start) === focus, `${start} isn't in slot ${focus}: ${before}`)
      const next = MARKERS[(markerIndex(start) + 1) % MARKERS.length]!.id
      await chooseMarker(page, next)
      const stepping = sampleBelt(page, root, 1600)
      await page.waitForTimeout(420)
      await shoot(page, `belt-${device}-step.png`, shots)
      const steps = checkPhases(await stepping, before.length, start, next)
      expect(steps === 1, `${steps} exits for one step`)
      const after = await belt(page, root, next)
      expect(after.indexOf(next) === before.indexOf(start), `${next} isn't in ${start}'s slot: ${before} → ${after}`)
      expect(
        JSON.stringify(after.slice(0, -1)) === JSON.stringify(before.slice(1)),
        `didn't move left one slot: ${before} → ${after}`
      )
      expect(
        JSON.stringify(after) === JSON.stringify(beltMarkers(after.length, next, focus)),
        `belt for ${next}: ${after}`
      )

      const far = MARKERS[(markerIndex(next) + 6) % MARKERS.length]!.id
      await chooseMarker(page, far)
      const jumping = sampleBelt(page, root, 7000)
      await page.waitForTimeout(1200)
      await shoot(page, `belt-${device}-jump.png`, shots)
      const frames = await jumping
      const jumpSteps = checkPhases(frames, before.length, next, far)
      expect(jumpSteps === Math.min(6, before.length), `${jumpSteps} steps for a jump of 6 on ${before.length} slots`)
      const jumped = await belt(page, root, far)
      await page.context().close()
      expect(
        JSON.stringify(jumped) === JSON.stringify(beltMarkers(jumped.length, far, focus)),
        `jump to ${far}: ${jumped}`
      )
      const took = frames.findIndex((f) => f.lit === far)

      return `${before.join(" ")} → ${after.join(" ")} → (jump to ${far}, ${jumpSteps} steps, lit after ${(frames[took]!.t - frames[0]!.t).toFixed(0)} ms) ${jumped.join(" ")}`
    })

  // Each marker in turn sits in the focus slot, so every neighbouring pair of labels is seen at least once.
  await check("the phone's vial labels never collide", async (shots) => {
    const { page } = await open(plain, VIEWPORTS.phone)
    const overlaps: Array<string> = []

    for (const marker of MARKERS) {
      await chooseMarker(page, marker.id)
      const shown = await belt(page, "[data-vial-row]", marker.id)
      expect(
        JSON.stringify(shown) === JSON.stringify(beltMarkers(shown.length, marker.id)),
        `belt for ${marker.id}: ${shown}`
      )

      const boxes = await page.$$eval("[data-vial-row] [data-vial] [data-label]", (labels) =>
        labels
          .map((label) => ({ text: label.textContent ?? "", ...label.getBoundingClientRect().toJSON() }))
          .sort((a, b) => a.left - b.left)
      )

      for (let i = 1; i < boxes.length; i++)
        if (boxes[i]!.left < boxes[i - 1]!.right) overlaps.push(`${boxes[i - 1]!.text} / ${boxes[i]!.text}`)
    }

    await shoot(page, "phone-labels.png", shots)
    await page.context().close()
    expect(overlaps.length === 0, `overlapping labels: ${[...new Set(overlaps)].join(", ")}`)

    return `${MARKERS.length} markers`
  })

  // The reel is held first (choosing its own marker pauses it), so the belt stays put while the levels are compared.
  await check("a hard shake spills the phone vials, and they refill once still", async (shots) => {
    const { page } = await open(plain, VIEWPORTS.phone)
    const held = await selectedMarker(page)
    await chooseMarker(page, held)
    await belt(page, "[data-vial-row]", held)
    const row = page.locator("[data-vial-row]").first()
    expect((await row.count()) > 0, "no [data-vial-row]")
    const before = await levels(page)
    expect(before.length >= 1 && before.every(Number.isFinite), `vial levels before: ${JSON.stringify(before)}`)

    const shake = () =>
      page.evaluate(() =>
        window.dispatchEvent(
          new DeviceMotionEvent("devicemotion", {
            acceleration: { x: 30, y: 0, z: 0 },
            accelerationIncludingGravity: { x: 30, y: 9.8, z: 0 },
            rotationRate: { alpha: 0, beta: 0, gamma: 0 },
            interval: 16
          })
        )
      )

    for (let i = 0; i < 8; i++) {
      await shake()
      await page.waitForTimeout(40)
    }

    const spilled = await row.getAttribute("data-spill")
    const during = await levels(page)
    await shoot(page, "spill.png", shots)
    expect(spilled === "true", `data-spill="${spilled}" after the shake`)
    expect(
      during.some((level, i) => level < before[i]!),
      `no level dropped: ${JSON.stringify(before)} → ${JSON.stringify(during)}`
    )

    const deadline = Date.now() + 4000

    while (Date.now() < deadline && (await row.getAttribute("data-spill")) !== "false") await page.waitForTimeout(100)
    await page.waitForTimeout(700)
    const after = await levels(page)
    await shoot(page, "refill.png", shots)
    expect((await row.getAttribute("data-spill")) === "false", "still spilled 4 s after the shake")
    expect(
      after.every((level, i) => Math.abs(level - before[i]!) <= 0.1),
      `levels didn't come back: ${JSON.stringify(before)} → ${JSON.stringify(after)}`
    )
    await page.context().close()

    return `levels ${JSON.stringify(before)} → ${JSON.stringify(during)} → ${JSON.stringify(after)}`
  })

  // The wave (sweep.ts) shows as a canvas the library adds to the prompt's box: shown while it runs, hidden after.
  const waveIn = async (page: Page, scope: string) => {
    const shown = page.waitForFunction(
      (scope) => document.querySelector<HTMLCanvasElement>(`${scope} canvas`)?.style.display === "block",
      scope,
      { timeout: 2000 }
    )

    return shown.then(
      () => true,
      () => false
    )
  }

  const waveOut = (page: Page, scope: string) =>
    page
      .waitForFunction(
        (scope) => document.querySelector<HTMLCanvasElement>(`${scope} canvas`)?.style.display === "none",
        scope,
        { timeout: 4000 }
      )
      .then(
        () => true,
        () => false
      )

  // The button under the prompt copies it, and so does the prompt itself; either sends the wave over the frame, shot
  // mid-run.
  await check(
    "the setup prompt is one fixed string, whatever the reels show, and each copy sends a wave",
    async (shots) => {
      const { page } = await open(plain, { ...VIEWPORTS.desktop, permissions: ["clipboard-read", "clipboard-write"] })

      const choose = async (reel: "agent" | "marker", name: string) => {
        const option = page
          .getByRole("listbox", { name: new RegExp(`^${reel}$`, "i") })
          .getByRole("option", { name, exact: true })
          .first()

        await option.click({ timeout: 2000 }).catch(() => option.dispatchEvent("click"))
        await page.waitForTimeout(400)
      }

      expect((await page.locator("#setup [role=tab]").count()) === 0, "the setup prompt still has tabs")
      const seen: Array<string> = []

      for (const [id, by] of [
        ["ferritin", "[data-copy-prompt]"],
        ["tsh", "[data-prompt]"]
      ] as const) {
        const marker = markerById(id).name
        await choose("marker", marker)
        await choose("agent", "Grok")
        const shown = (await page.locator("#setup [data-prompt]").innerText()).trim()
        await page.locator(`#setup ${by}`).hover()
        await page.waitForTimeout(600)
        await page.locator(`#setup ${by}`).click()
        const waved = await waveIn(page, "#setup")
        await page.locator("#setup").screenshot({ path: `${OUT}/sweep-${id}.png` })
        shots.push(`sweep-${id}.png`)
        expect(waved, `no wave over the prompt after a click on ${by}`)
        expect(await waveOut(page, "#setup"), `the wave over the prompt never ended after a click on ${by}`)
        const clipboard = await page.evaluate(() => navigator.clipboard.readText())
        await shoot(page, `prompt-${id}.png`, shots)
        expect(!shown.includes(marker), `[data-prompt] follows the reel to "${marker}"`)
        expect(shown.includes("https://bloodwork.sh/llms.txt"), "[data-prompt] lacks the llms.txt link")
        expect(clipboard === SETUP_PROMPT, `clipboard with the reel on ${marker}:\n${clipboard}\n≠\n${SETUP_PROMPT}`)
        seen.push(`${marker} by ${by}`)
      }

      await page.context().close()

      return seen.join(", ")
    }
  )

  // The prompt is clicked near its top-left corner: the button is the prompt's full width, wider than the box it
  // scrolls in.
  await check("How it works' compact prompt copies the setup prompt and sends a wave", async (shots) => {
    const { page } = await open(plain, { ...VIEWPORTS.desktop, permissions: ["clipboard-read", "clipboard-write"] })
    const scope = '#how-it-works [data-step="connect"]'
    const prompt = page.locator(`${scope} [data-prompt]`)
    const nearTopLeft = { x: 24, y: 12 }
    await prompt.scrollIntoViewIfNeeded()
    await prompt.hover({ position: nearTopLeft })
    await page.waitForTimeout(600)
    await prompt.click({ position: nearTopLeft })
    const waved = await waveIn(page, scope)
    await page.locator(scope).screenshot({ path: `${OUT}/sweep-how-it-works.png` })
    shots.push("sweep-how-it-works.png")
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())

    const scroller = await prompt.evaluate((element) => {
      const box = element.parentElement!

      return { whole: box.clientHeight >= box.scrollHeight, height: box.clientHeight }
    })

    await page.context().close()
    expect(waved, "no wave over the compact prompt")
    expect(clipboard === SETUP_PROMPT, `copied:\n${clipboard}`)
    expect(scroller.whole, `the compact prompt is cut off (${scroller.height}px tall, scrolls vertically)`)

    return `${scroller.height}px tall`
  })

  await check("under reduced motion a copy sends no wave and loads no wave code", async () => {
    const { page } = await open(plain, {
      ...VIEWPORTS.desktop,
      reducedMotion: "reduce",
      permissions: ["clipboard-read", "clipboard-write"]
    })

    const chunks: Array<string> = []
    page.on("request", (request) => /\/assets\/glimm-[^/]*\.js$/.test(request.url()) && chunks.push(request.url()))
    await page.locator("#setup [data-copy-prompt]").hover()
    await page.waitForTimeout(600)
    await page.locator("#setup [data-copy-prompt]").click()
    await page.waitForTimeout(1500)
    const canvases = await page.locator("#setup canvas").count()
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())
    await page.context().close()
    expect(clipboard === SETUP_PROMPT, `copied:\n${clipboard}`)
    expect(canvases === 0, `${canvases} wave canvas(es) under reduced motion`)
    expect(chunks.length === 0, `wave code loaded under reduced motion: ${chunks.join(", ")}`)

    return "copied, no canvas, no chunk"
  })

  await check("the setup prompt shows as written and scrolls inside its frame on a phone", async (shots) => {
    const { page } = await open(plain, VIEWPORTS.phone)

    const m = await page.evaluate(() => ({
      prompts: [...document.querySelectorAll<HTMLElement>("[data-prompt]")].map((element) => ({
        whiteSpace: getComputedStyle(element).whiteSpace,
        scrolls: element.parentElement!.scrollWidth > element.parentElement!.clientWidth
      })),
      text: document.querySelector<HTMLElement>("#setup [data-prompt]")!.innerText,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    }))

    await page.locator("#setup").screenshot({ path: `${OUT}/prompt-phone.png` })
    shots.push("prompt-phone.png")
    await page.context().close()
    expect(m.prompts.length === 3, `${m.prompts.length} prompts (hero, How it works, the closing call)`)
    expect(
      m.prompts.every((prompt) => prompt.whiteSpace === "pre" && prompt.scrolls),
      `prompts wrap or don't scroll: ${JSON.stringify(m.prompts)}`
    )
    expect(m.text.trim() === SETUP_PROMPT, `the prompt shows as:\n${m.text}`)
    expect(m.overflow <= 0, `${m.overflow}px horizontal page overflow`)

    return "white-space: pre, scrolls inside, no page overflow"
  })

  // The client chips under the hero's and the closing call's prompt: each opens its client's steps, the install links
  // carry the server's URL, and an open panel neither widens the block nor the page.
  await check("each client chip opens its own install steps, and the install links carry the server", async (shots) => {
    const { page } = await open(plain, VIEWPORTS.phone)
    const setup = page.locator("#setup")
    const width = await setup.evaluate((element) => element.getBoundingClientRect().width)
    const chips = await setup.locator("[data-client]").evaluateAll((elements) => elements.map((e) => e.dataset.client!))
    const opened: Array<string> = []

    for (const id of chips) {
      await setup.locator(`[data-client="${id}"]`).click()
      expect((await setup.locator("[data-client-panel]").getAttribute("data-client-panel")) === id, `${id} didn't open`)
      opened.push(id)
    }

    await setup.locator('[data-client="cursor"]').click()
    const cursor = new URL((await setup.locator("[data-client-panel] a").getAttribute("href"))!)
    await setup.locator('[data-client="vscode"]').click()
    const vscode = (await setup.locator("[data-client-panel] a").getAttribute("href"))!
    await setup.locator('[data-client="claude-code"]').click()
    await setup.screenshot({ path: `${OUT}/client-chips-phone.png` })
    shots.push("client-chips-phone.png")

    const m = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      width: document.querySelector("#setup")!.getBoundingClientRect().width,
      commands: [...document.querySelectorAll<HTMLElement>("#setup [data-client-panel] code")].map((e) => e.innerText)
    }))

    await page.locator('#setup [data-client="claude-code"]').click()
    const closed = await setup.locator("[data-client-panel]").isHidden()
    await page.context().close()

    expect(chips.length === 7, `${chips.length} chips: ${chips.join(", ")}`)
    expect(JSON.parse(atob(cursor.searchParams.get("config")!)).url === MCP_URL, `Cursor's link: ${cursor}`)
    expect(
      JSON.parse(decodeURIComponent(vscode.replace("vscode:mcp/install?", ""))).url === MCP_URL,
      `VS Code's: ${vscode}`
    )
    expect(
      m.commands.some((command) => command.includes(`bloodwork ${MCP_URL}`)),
      `Claude Code's: ${m.commands}`
    )
    expect(m.width === width, `the open panel widened the block from ${width} to ${m.width}`)
    expect(m.overflow <= 0, `${m.overflow}px horizontal page overflow`)
    expect(closed, "a second click didn't close the panel")

    return `${opened.join(", ")} open; Cursor and VS Code links carry ${MCP_URL}`
  })

  // The first paint's budget: no stylesheet request before it (Start inlines the site's one stylesheet), the page and its
  // first-screen fonts within their sizes, the first paint within 500 ms here, and next to no layout shift (the reels
  // animate their width, which nudges the comma after them by a fraction of a pixel per turn). Start's module scripts
  // load async beside it (preloaded at low priority), so the scripts requested before the first paint are recorded,
  // not failed. The same budget, with a larger page for the catalog's table pages, holds for one page of each type
  // (`firstPaintWithin`, below the catalog's checks).
  const firstPaintWithin = async (path: string, budget: number) => {
    const html = await (await fetch(PREVIEW + path)).text()
    const htmlGzip = Bun.gzipSync(html).length
    expect(!/<link rel="stylesheet"/.test(html), `${path} links a stylesheet instead of inlining it`)
    expect(htmlGzip <= budget, `${path} is ${htmlGzip} bytes gzipped (budget ${budget.toLocaleString("en-US")})`)
    const seen: Array<string> = [`page ${htmlGzip} B gz`]

    for (const device of ["phone", "desktop"] as const) {
      const { page } = await open(plain, VIEWPORTS[device], path)
      await page.waitForTimeout(2500)

      const timing = await page.evaluate(
        () =>
          new Promise<{
            fcp: number
            early: Array<string>
            scripts: number
            fonts: number
            shift: number
            shifted: Array<string>
          }>((done) => {
            let shift = 0
            const shifted = new Set<string>()

            new PerformanceObserver((list) => {
              for (const entry of list.getEntries() as Array<
                PerformanceEntry & { value: number; hadRecentInput: boolean; sources: Array<{ node?: Node }> }
              >)
                if (!entry.hadRecentInput) {
                  shift += entry.value

                  for (const source of entry.sources)
                    shifted.add(source.node?.parentElement?.outerHTML.slice(0, 60) ?? "?")
                }
            }).observe({ type: "layout-shift", buffered: true })

            setTimeout(() => {
              const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0
              const resources = performance.getEntriesByType("resource") as Array<PerformanceResourceTiming>
              const entry = resources.find((r) => /\/assets\/index-[^/]+\.js$/.test(r.name))?.startTime ?? Infinity

              done({
                fcp,
                early: resources.filter((r) => r.startTime < fcp && /\.css$/.test(r.name)).map((r) => r.name),
                scripts: resources.filter((r) => r.startTime < fcp && /\.js$/.test(r.name)).length,
                fonts: resources
                  .filter((r) => r.name.endsWith(".woff2") && r.startTime < Math.max(fcp, entry))
                  .reduce((sum, r) => sum + r.encodedBodySize, 0),
                shift,
                shifted: [...shifted]
              })
            }, 100)
          })
      )

      await page.context().close()
      expect(timing.early.length === 0, `${path} ${device}: before the first paint: ${timing.early.join(", ")}`)
      expect(
        timing.shift < 0.01,
        `${path} ${device}: layout shift ${timing.shift.toFixed(4)} in ${timing.shifted.join(", ")}`
      )
      expect(
        timing.fonts <= 45_000,
        `${path} ${device}: ${timing.fonts} bytes of fonts by the first paint (budget 45,000)`
      )
      expect(timing.fcp <= 500, `${path} ${device}: first paint at ${timing.fcp.toFixed(0)} ms (budget 500)`)
      seen.push(
        `${device}: FCP ${timing.fcp.toFixed(0)} ms, ${timing.scripts} scripts before it, fonts ${timing.fonts} B, CLS ${timing.shift.toFixed(4)}`
      )
    }

    return seen.join("; ")
  }

  await check("the first paint waits on no stylesheet, within its budget, and nothing shifts", () =>
    firstPaintWithin("/", 32_000)
  )

  await check("the console prints the drip and the bit", async () => {
    const { page, logs: pending } = await open(plain, VIEWPORTS.desktop)
    const logs = (await Promise.all(pending)).map(String)
    await page.context().close()
    const drip = logs.find((log) => log.includes(BIT))
    expect(drip, `no console line with "${BIT}"`)
    expect(drip!.includes("█"), "the bit's console.log has no drip")
    const lines = drip!.replace(/%c/g, "").split("\n")
    expect(lines.includes(BIT), `no line that is exactly "${BIT}"`)
    expect(
      logs.some((log) => log.includes("https://mcp.bloodwork.sh")),
      "no console line with the MCP URL"
    )
    await writeFile(`${OUT}/console.txt`, logs.join("\n\n"))

    return `${logs.length} logs (console.txt)`
  })

  await check("pa.js loads after hydration with its code, and the CSP lets it load and send", async () => {
    const html = await Bun.file(`${DIST}/index.html`).text()
    const csp = (await fetch(PREVIEW)).headers.get("content-security-policy") ?? ""
    const { page } = await open(plain, VIEWPORTS.desktop)
    await page.waitForFunction(() => document.getElementById("pianjs"))

    const tag = await page.evaluate(() => {
      const script = document.querySelector<HTMLScriptElement>("script#pianjs")

      return { src: script?.src, code: script?.dataset.code }
    })

    await page.context().close()
    expect(!/<script[^>]+api\.pirsch\.io/.test(html), "the prerendered page loads pa.js before it hydrates")
    expect(
      tag.src === "https://api.pirsch.io/pa.js" && tag.code === PIRSCH_CODE,
      `the page's pa.js: ${JSON.stringify(tag)}`
    )
    expect(/script-src [^;]*https:\/\/api\.pirsch\.io/.test(csp), `script-src doesn't allow pa.js: ${csp}`)
    expect(/connect-src [^;]*https:\/\/api\.pirsch\.io/.test(csp), `connect-src doesn't allow Pirsch: ${csp}`)

    return undefined
  })

  await check("a viewport's scroll sends one scrolled event, and none before it", async () => {
    const { page } = await open(plain, VIEWPORTS.desktop)
    await page.waitForTimeout(500)
    const scrolled = async () => (await pirschEvents(page)).filter((e) => e.name === "scrolled")
    const before = (await scrolled()).length
    const viewport = await page.evaluate(() => window.innerHeight)
    await page.mouse.wheel(0, viewport / 2)
    await page.waitForTimeout(300)
    const half = (await scrolled()).length
    await page.mouse.wheel(0, viewport)
    await page.waitForTimeout(300)
    await page.mouse.wheel(0, viewport * 2)
    await page.waitForTimeout(500)
    const after = await scrolled()
    await page.context().close()
    expect(before === 0 && half === 0, `scrolled before a full viewport: ${before} on load, ${half} at half`)
    expect(after.length === 1 && after[0]!.meta.path === "/", `after three viewports: ${JSON.stringify(after)}`)

    return undefined
  })

  // The install links open other apps, so their navigation is prevented: the click is the event. Closing a chip sends
  // nothing.
  await check("prompt copies and the install chips, commands and links send their events", async () => {
    const { page } = await open(plain, { ...VIEWPORTS.desktop, permissions: ["clipboard-read", "clipboard-write"] })
    await page.evaluate(() =>
      window.addEventListener(
        "click",
        (event) => {
          if (event.target instanceof Element && event.target.closest("[data-client-panel] a")) event.preventDefault()
        },
        true
      )
    )
    await page.locator("#setup [data-copy-prompt]").click()
    const how = page.locator('#how-it-works [data-step="connect"] [data-prompt]')
    await how.scrollIntoViewIfNeeded()
    await how.click({ position: { x: 24, y: 12 } })
    const setup = page.locator("#setup")
    await setup.locator('[data-client="claude-code"]').click()
    await setup.locator("[data-client-panel] [data-copy-command]").first().click()
    await setup.locator('[data-client="cursor"]').click()
    await setup.locator("[data-client-panel] a").click()
    await setup.locator('[data-client="cursor"]').click()
    await page.waitForTimeout(300)
    const events = (await pirschEvents(page)).filter((e) => e.name !== "scrolled")
    await page.context().close()

    const expected: Array<PirschEvent> = [
      { name: "prompt_copied", meta: { where: "hero" } },
      { name: "prompt_copied", meta: { where: "how_it_works" } },
      { name: "install_opened", meta: { client: "claude-code" } },
      { name: "install_command_copied", meta: { client: "claude-code" } },
      { name: "install_opened", meta: { client: "cursor" } },
      { name: "install_link_clicked", meta: { client: "cursor" } }
    ]

    expect(JSON.stringify(events) === JSON.stringify(expected), `events: ${JSON.stringify(events)}`)

    return events.map((e) => `${e.name} ${Object.values(e.meta).join(",")}`).join("; ")
  })

  await check("no console or page errors on load", async () => {
    const unique = [...new Set(errorsSeen)]
    expect(unique.length === 0, unique.join("\n"))

    return undefined
  })

  // ── negotiation, as the Worker serves it ──

  const get = (path: string, accept?: string, method = "GET") =>
    fetch(PREVIEW + path, { method, headers: accept === undefined ? {} : { Accept: accept } })

  const isMarkdown = (response: Response) =>
    response.headers.get("content-type") === "text/markdown; charset=utf-8" &&
    /^\d+$/.test(response.headers.get("x-markdown-tokens") ?? "") &&
    response.headers.get("x-robots-tag") === "noindex, follow"

  for (const page of PAGES)
    await check(`${page.markdown} is markdown with its headers`, async () => {
      const response = await get(page.markdown)
      const body = await response.text()
      expect(response.status === 200, `status ${response.status}`)
      expect(isMarkdown(response), `headers: ${JSON.stringify(Object.fromEntries(response.headers))}`)
      expect(body.startsWith("# "), "doesn't start with an H1")
      expect(body.includes(`\n## ${HEADLINE}\n`), `the hero's heading isn't "## ${HEADLINE}"`)
      const head = await get(page.markdown, undefined, "HEAD")
      expect(isMarkdown(head) && (await head.text()) === "", "HEAD differs")
      await writeFile(`${OUT}/${page.markdown.slice(1).replace(/\//g, "-")}`, body)

      const links = [...body.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]!)
      const relative = links.filter((link) => !/^(https:|mailto:)/.test(link))
      expect(relative.length === 0, `relative links: ${relative.join(", ")}`)
      expect(!body.includes("/q/"), "mentions /q/")

      const prompt = SETUP_PROMPT
      expect(body.includes(`\`\`\`text\n${prompt}\n\`\`\``), "the setup prompt isn't a fenced block")

      const steps = body.split("### How it works")[1]?.split(/\n### /)[0] ?? ""
      const numbers = [...steps.matchAll(/^(\d+)\. /gm)].map((match) => match[1])
      expect(numbers.join() === "1,2,3,4,5,6", `How it works lists ${numbers.join() || "nothing"}`)
      expect(steps.match(/^\d+\. #### /gm)?.length === 6, "How it works hasn't six step headings")
      expect(
        steps.includes(`\`\`\`text\n${prompt}\n\`\`\``.replace(/^(?=.)/gm, "   ")),
        "How it works' step 1 isn't the setup prompt fenced inside its list item"
      )

      return `${links.length} links, ${response.headers.get("x-markdown-tokens")} tokens`
    })

  await check("Accept negotiation on /", async () => {
    const cases: Array<[string | undefined, boolean]> = [
      ["text/markdown", true],
      ["text/markdown, text/html;q=0.5", true],
      ["text/markdown;q=0.5, text/html", false],
      ["text/markdown;q=0, text/html", false],
      ["text/markdown, text/html", true],
      ["text/markdown, text/html, */*", true],
      ["text/markdown;q=1.0, text/html;q=0.9", true],
      ["*/*", false],
      [undefined, false],
      [BROWSER_ACCEPT, false],
      ["text/*", false]
    ]

    for (const [accept, markdown] of cases) {
      const response = await get("/", accept)
      const type = response.headers.get("content-type") ?? ""
      expect(response.status === 200, `${accept}: status ${response.status}`)
      expect(response.headers.get("vary") === "Accept", `${accept}: no Vary: Accept`)
      expect(
        markdown || response.headers.get("link") === '</index.md>; rel="alternate"; type="text/markdown"',
        `${accept}: HTML without the twin's Link header (${response.headers.get("link")})`
      )
      expect(
        markdown ? isMarkdown(response) : type.startsWith("text/html"),
        `Accept ${accept ?? "(none)"} → ${type}, wanted ${markdown ? "markdown" : "HTML"}`
      )
    }

    return `${cases.length} Accept headers`
  })

  await check("a missing page is a 404 that points to / and /llms.txt, as HTML or markdown", async () => {
    const cases: Array<[string, string | undefined, string]> = [
      ["/missing", BROWSER_ACCEPT, "text/html"],
      ["/missing", undefined, "text/html"],
      ["/missing", "text/markdown", "text/markdown"],
      ["/missing.md", undefined, "text/markdown"]
    ]

    for (const [path, accept, type] of cases) {
      const response = await get(path, accept)
      const body = await response.text()
      expect(response.status === 404, `${path} (${accept}): status ${response.status}`)
      expect(
        response.headers.get("content-type")?.startsWith(type),
        `${path} (${accept}): ${response.headers.get("content-type")}`
      )
      expect(response.headers.get("x-robots-tag") === "noindex", `${path} (${accept}): no X-Robots-Tag: noindex`)
      expect(response.headers.get("vary") === "Accept", `${path} (${accept}): no Vary: Accept`)
      expect(
        body.includes("/llms.txt") && (body.includes('href="/"') || body.includes(`${ORIGIN}/`)),
        `${path}: ${body}`
      )
    }

    const markdown = await (await get("/missing.md")).text()
    expect(markdown.startsWith("# Not found\n") && markdown.includes(`${ORIGIN}/index.md`), markdown)
    expect(!markdown.includes("<"), "the markdown 404 has HTML in it")

    const head = await get("/missing", BROWSER_ACCEPT, "HEAD")
    expect(head.status === 404 && (await head.text()) === "", `HEAD /missing: ${head.status}`)

    return `${cases.length} misses, and HEAD`
  })

  await check("the HTML 404 carries the site's CSP, whose nonce every inline script carries", async () => {
    const response = await get("/missing", BROWSER_ACCEPT)
    const html = await response.text()
    const csp = response.headers.get("content-security-policy") ?? ""
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1]
    expect(nonce, `the 404's CSP has no nonce: ${csp}`)
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map((match) => match[1] ?? "")
    expect(scripts.length > 0, "no scripts")
    expect(
      scripts.every((attrs) => attrs.includes(`nonce="${nonce}"`)),
      `a script without the nonce: ${scripts.find((attrs) => !attrs.includes(`nonce="${nonce}"`))}`
    )
    expect(!/<(?:link|script)[^>]+(?:href|src)="https?:/.test(html), "the 404 loads something from another origin")
    expect(html.includes('<meta name="robots" content="noindex"'), "no robots noindex meta")
    const again = (await get("/missing", BROWSER_ACCEPT)).headers.get("content-security-policy") ?? ""
    expect(again !== csp, "the nonce didn't change between responses")

    return `${scripts.length} scripts; ${(html.length / 1024).toFixed(1)} KB, ${(Bun.gzipSync(html).length / 1024).toFixed(1)} KB gzipped`
  })

  // What a fetcher that strips tags reads of the 404: what happened, the ways out and the whole setup prompt.
  await check("the HTML 404 reads as text once its tags are stripped", async () => {
    const html = await (await get("/missing", BROWSER_ACCEPT)).text()

    const text = html
      .replace(/<(style|script)\b[\s\S]*?<\/\1>/g, "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim()

    await writeFile(`${OUT}/404.txt`, text)

    for (const words of [
      "Not found",
      "We drew a blank.",
      "Back to bloodwork.sh",
      "/llms.txt",
      "Give this to your agent"
    ])
      expect(text.includes(words), `no "${words}" in: ${text}`)
    expect(text.includes(SETUP_PROMPT.replace(/\s+/g, " ")), "the setup prompt isn't there whole")

    return "404.txt"
  })

  // The 404 in a browser, served as the Worker serves it (with the site's CSP, so a refused script is an error).
  const MISSING = "/results/apob-2019"

  // Collects the page's errors, except its own 404, which is logged as a failed load and is the point.
  const open404 = async (options: BrowserContextOptions) => {
    const page = await (await plain.newContext(options)).newPage()
    const errors: Array<string> = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error" && !message.location().url.endsWith(MISSING)) errors.push(message.text())
    })
    page.on("response", (response) => {
      if (response.status() >= 400 && !response.url().endsWith(MISSING))
        errors.push(`${response.url()}: ${response.status()}`)
    })
    const response = await page.goto(PREVIEW + MISSING, { waitUntil: "networkidle" })
    expect(response?.status() === 404, `status ${response?.status()}`)
    await page.waitForSelector("[data-scene][data-state]")

    return { page, errors }
  }

  // The tube drips into the pool a few times before the first shot. Pricks land in the dark beside the tube, knocks on
  // the tube (the scene's centre column, a third of the way down); a drag across the dark keeps drawing blood along its
  // path, and the third knock shatters the tube, its blood spilling into the pool. After that the frame still changes
  // on its own (it's alive) and nothing scrolls sideways.
  for (const [device, options] of Object.entries(VIEWPORTS))
    await check(`the 404 page drips and takes pricks and knocks: ${device}`, async (shots) => {
      const { page, errors } = await open404({ ...options, permissions: ["clipboard-read", "clipboard-write"] })
      const scene = page.locator("[data-scene]")
      expect((await scene.getAttribute("data-state")) === "running", "the scene isn't running")
      expect((await page.locator("[data-path]").textContent()) === MISSING, "the missing path isn't shown")
      expect(await page.locator("[data-hint]").isVisible(), "no hint")
      await page.waitForTimeout(3000)
      await shoot(page, `404-${device}.png`, shots)

      const box = (await scene.boundingBox())!
      const knockTube = () => page.mouse.click(box.x + box.width / 2 + 6, box.y + box.height * 0.35)
      await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.3)
      await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.2)
      await knockTube()
      await page.waitForTimeout(250)
      await shoot(page, `404-${device}-poked.png`, shots)
      expect((await scene.getAttribute("data-pricks")) === "2", `pricks: ${await scene.getAttribute("data-pricks")}`)
      expect((await scene.getAttribute("data-knocks")) === "1", `knocks: ${await scene.getAttribute("data-knocks")}`)

      await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.15)
      await page.mouse.down()

      for (let step = 1; step <= 12; step++)
        await page.mouse.move(box.x + box.width * (0.1 + step * 0.02), box.y + box.height * (0.15 + step * 0.01))

      await page.mouse.up()
      const bled = Number(await scene.getAttribute("data-bled"))
      expect(bled >= 5, `a drag drew blood ${bled} times`)

      for (let knock = 0; knock < 2; knock++) {
        await page.waitForTimeout(150)
        await knockTube()
      }

      expect((await scene.getAttribute("data-broken")) === "true", `not broken after 3 knocks`)
      await page.waitForTimeout(1500)
      await shoot(page, `404-${device}-broken.png`, shots)

      const before = await scene.screenshot()
      await page.waitForTimeout(400)
      expect(!(await scene.screenshot()).equals(before), "the scene didn't move")
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow <= 0, `scrolls sideways by ${overflow}px`)

      await page.locator("[data-copy-prompt]").click()
      const clipboard = await page.evaluate(() => navigator.clipboard.readText())
      expect(clipboard === SETUP_PROMPT, `copied:\n${clipboard}`)
      expect((await page.locator("[data-copy-prompt]").textContent()) === "Copied", "the button didn't say Copied")
      await shoot(page, `404-${device}-full.png`, shots, true)
      await page.context().close()
      expect(errors.length === 0, errors.join("\n"))

      return undefined
    })

  await check("the 404 page under reduced motion is one still frame that ignores pricks", async (shots) => {
    const { page, errors } = await open404({ ...VIEWPORTS.phone, reducedMotion: "reduce" })
    const scene = page.locator("[data-scene]")
    expect((await scene.getAttribute("data-state")) === "still", `state ${await scene.getAttribute("data-state")}`)
    expect(!(await page.locator("[data-hint]").isVisible()), "the hint shows under reduced motion")
    await page.waitForTimeout(500)
    const first = await scene.screenshot()
    const box = (await scene.boundingBox())!
    await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.3)
    await page.waitForTimeout(700)
    expect((await scene.screenshot()).equals(first), "the still frame changed")
    await shoot(page, "404-phone-reduced.png", shots)
    await page.context().close()
    expect(errors.length === 0, errors.join("\n"))

    return undefined
  })

  // What a fetcher that strips tags reads of the hero's heading: the selected words only, not every reel item.
  await check("the hero's heading reads as one sentence once its tags are stripped", async () => {
    const html = await (await get("/", BROWSER_ACCEPT)).text()
    const h1 = /<h1\b[\s\S]*?<\/h1>/.exec(html)?.[0] ?? ""

    const text = h1
      .replace(/<br\s*\/?>/g, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .replace(/ ([,.])/g, "$1")
      .trim()

    expect(text === HEADLINE, `the heading reads "${text}"`)

    return text
  })

  // (A path the site doesn't have is the 404 page, in markdown when asked for it; never a twin.)
  await check("/q/<id> is never a markdown twin", async () => {
    for (const path of ["/q/abc", "/q/abc.md", "/q/abc/index.md"]) {
      const response = await get(path, "text/markdown")
      expect(
        response.status === 404 || !(response.headers.get("content-type") ?? "").includes("markdown"),
        `${path} answered markdown (${response.status})`
      )
      expect(negotiate(new Request(ORIGIN + path, { headers: { Accept: "text/markdown" } })) === null, path)
    }

    return undefined
  })

  await check("head tags point to the twin and llms.txt", async () => {
    const html = await (await get("/", BROWSER_ACCEPT)).text()

    for (const tag of [
      '<link rel="canonical" href="https://bloodwork.sh/"',
      '<link rel="alternate" type="text/markdown" href="/index.md"',
      'href="/llms.txt"',
      '<meta name="description"',
      '<meta property="og:title"',
      '<meta name="theme-color" content="#0a0606"'
    ])
      expect(html.includes(tag), `missing ${tag}`)

    return undefined
  })

  // og.png's size is read from its IHDR chunk: width and height at bytes 16 and 20, after the 8-byte signature and the
  // chunk's length and type.
  await check("share tags name og.png, served as a 1200×630 PNG", async () => {
    const html = await (await get("/", BROWSER_ACCEPT)).text()
    const meta = (key: string) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]

    for (const key of ["og:title", "og:description", "og:type", "og:site_name", "og:image:alt", "twitter:image:alt"])
      expect(meta(key), `missing ${key}`)
    expect(meta("og:url") === `${ORIGIN}/`, `og:url is ${meta("og:url")}`)
    expect(meta("og:image") === `${ORIGIN}/og.png`, `og:image is ${meta("og:image")}`)
    expect(meta("twitter:image") === `${ORIGIN}/og.png`, `twitter:image is ${meta("twitter:image")}`)
    expect(meta("twitter:card") === "summary_large_image", `twitter:card is ${meta("twitter:card")}`)
    expect(meta("og:image:width") === "1200" && meta("og:image:height") === "630", "og:image size isn't 1200×630")

    const response = await get("/og.png")
    expect(response.ok, `/og.png answered ${response.status}`)
    expect(response.headers.get("content-type") === "image/png", `/og.png is ${response.headers.get("content-type")}`)
    const png = new DataView(await response.arrayBuffer())
    const [width, height] = [png.getUint32(16), png.getUint32(20)]
    expect(width === 1200 && height === 630, `/og.png is ${width}×${height}`)

    return `${png.byteLength} bytes`
  })

  await check("llms.txt, llms-full.txt, ai.txt, robots.txt, sitemap.xml", async () => {
    const files: Record<string, string> = {}

    for (const name of ["llms.txt", "llms-full.txt", "ai.txt", "robots.txt", "sitemap.xml"]) {
      const response = await get(`/${name}`)
      expect(response.status === 200, `/${name}: status ${response.status}`)
      files[name] = await response.text()
      expect(files[name]!.trim(), `/${name} is empty`)
      await writeFile(`${OUT}/${name}`, files[name]!)
    }

    const llms = files["llms.txt"]!
    expect(llms.startsWith("# ") && llms.includes("\n> "), "llms.txt has no H1 and summary")
    expect(
      llms.includes("## Set up") && llms.includes("claude mcp add --transport http"),
      "llms.txt lacks the setup steps"
    )
    expect(
      llms.includes("tempo wallet login") &&
        llms.includes("https://wallet-mcp.coinbase.com") &&
        llms.includes("POST https://bloodwork.sh/v1/orders"),
      "llms.txt lacks the wallet step"
    )

    for (const page of PAGES) {
      expect(llms.includes(`](${ORIGIN}${page.markdown})`), `llms.txt doesn't list ${page.markdown}`)
      expect(files["llms-full.txt"]!.includes(`<!-- source: ${ORIGIN}${page.path} -->`), `llms-full lacks ${page.path}`)
      expect(
        files["sitemap.xml"]!.includes(`<loc>${ORIGIN}${page.path}</loc>`) === (page.path === "/"),
        `the sitemap ${page.path === "/" ? "lacks" : "lists"} ${page.path} (only the homepage is indexed)`
      )
    }

    expect(!files["sitemap.xml"]!.includes("/404"), "the sitemap lists the 404 page")

    const twin = await (await get("/index.md")).text()
    expect(
      twin.includes("| Your agent orders and books | Yes | No | No | No |"),
      "the twin's comparison isn't a GFM table with Yes/No cells"
    )
    expect(
      llms.includes(SANDBOX_NOTICE.agent) && twin.includes(SANDBOX_NOTICE.rest),
      "the sandbox notice is missing from llms.txt or the twin"
    )

    for (const name of ["llms.txt", "llms-full.txt", "sitemap.xml"])
      expect(!/https?:\/\/[^\s)]*\/q\//.test(files[name]!), `${name} links a /q/ page`)
    expect(!files["sitemap.xml"]!.includes(".md<"), "sitemap lists a markdown twin")
    expect(
      /^Allow: \/$/m.test(files["robots.txt"]!) &&
        /^Disallow: \/q\/$/m.test(files["robots.txt"]!) &&
        !/^Disallow: \/$/m.test(files["robots.txt"]!),
      "robots.txt doesn't allow everything but /q/"
    )
    expect(files["ai.txt"]!.includes("## Permissions") && files["ai.txt"]!.includes("## Restrictions"), "ai.txt")

    return `${PAGES.length} page(s)`
  })

  // bloodwork.sh runs in sandbox mode: only the homepage is indexed (its head's robots meta replaces the root's
  // noindex); every other page (the 404 too) says noindex in its head and its X-Robots-Tag, and so does every twin and
  // agent file. The banner is on every page but the 404.
  await check("only the homepage is indexed, and the sandbox banner is on every page", async () => {
    const pages = [...PUBLIC_PAGES.map((page) => page.path), "/missing"]

    const files = [
      ...PUBLIC_PAGES.map((page) => page.markdown),
      "/llms.txt",
      "/llms-full.txt",
      "/ai.txt",
      "/robots.txt"
    ]

    for (const path of pages) {
      const response = await get(path, BROWSER_ACCEPT)
      const html = await response.text()
      const meta = /<meta name="robots" content="noindex"\s*\/?>/.test(html)
      const header = response.headers.get("x-robots-tag")?.includes("noindex") ?? false
      const indexed = path === "/"
      expect(meta === !indexed, `${path}: robots noindex meta is ${meta}`)
      expect(header === !indexed, `${path}: X-Robots-Tag noindex is ${header}`)

      if (indexed)
        expect(/<meta name="robots" content="index, follow"\s*\/?>/.test(html), "/: no index, follow robots meta")
      const banner = path !== "/missing"
      expect(
        html.includes("data-sandbox") === banner,
        `${path}: the sandbox banner is ${!banner ? "there" : "missing"}`
      )
    }

    for (const path of files) {
      const response = await get(path)
      await response.arrayBuffer()
      const header = response.headers.get("x-robots-tag")?.includes("noindex") ?? false
      expect(header, `${path}: X-Robots-Tag noindex is ${header}`)
    }

    return `${pages.length} pages and ${files.length} twins and agent files`
  })

  // ── the blood tests' pages (src/labTests/), as the Worker serves them ──

  // What a fetcher without JS reads: the HTML's text with its style, scripts and tags stripped.
  // As a fetcher that strips tags reads the page: comments (React's text separators among them) are nothing.
  const stripped = (html: string) =>
    html
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(style|script)\b[\s\S]*?<\/\1>/g, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim()

  const apob = TEST_PAGES_DATA.find((data) => data.entry.slug === "apob")!

  // The answer, prices included, comes first: its first price within the first words of the page's main content.
  await check("every test and panel page's prices are in its raw HTML, the answer first", async () => {
    const seen: Array<string> = []

    for (const data of TEST_PAGES_DATA) {
      const response = await get(data.path, BROWSER_ACCEPT)
      const html = await response.text()
      const text = stripped(html)
      expect(response.status === 200, `${data.path}: status ${response.status}`)
      expect(
        response.headers.get("link") === `<${data.markdown}>; rel="alternate"; type="text/markdown"`,
        `${data.path}: Link ${response.headers.get("link")}`
      )

      const main = stripped(/<main>[\s\S]*<\/main>/.exec(html)?.[0] ?? "")
      const first = main.split(" ").slice(0, 60).join(" ")
      expect(main.includes(data.answer), `${data.path}: the answer isn't in <main>`)
      const firstPrice = data.answer.match(/\$[\d,.]+/)?.[0] ?? ""
      expect(
        firstPrice &&
          first
            .split(" ")
            .slice(0, 40 + 8)
            .join(" ")
            .includes(firstPrice),
        `${data.path}: no price early`
      )

      for (const lab of ["quest", "labcorp"] as const)
        for (const version of data.test[lab]) {
          for (const price of [priceText(version, "card_cents"), priceText(version, "wallet_cents")])
            expect(text.includes(price), `${data.path}: ${LAB_NAMES[lab]} ${version.code} ${price} missing`)
          expect(text.includes(version.code), `${data.path}: code ${version.code} missing`)

          for (const report of version.reports)
            expect(!report.loinc || text.includes(report.loinc), `${data.path}: LOINC ${report.loinc} missing`)
        }

      expect(text.includes(SETUP_PROMPT), `${data.path}: no setup prompt`)
      expect(text.includes(`“${data.entry.ask}”`), `${data.path}: no ask`)
      expect(text.includes("water only for 8 to 12 hours"), `${data.path}: no fasting line`)
      expect(text.includes("New York, New Jersey and Rhode Island"), `${data.path}: no who-can-order line`)
      expect(text.includes("paid in cash"), `${data.path}: doesn't say it's cash pay`)
      expect(text.includes(SANDBOX_NOTICE.rest), `${data.path}: no sandbox notice`)
      expect(text.includes(`Prices checked ${CATALOG.checked}`), `${data.path}: no checked date`)
      seen.push(`${data.entry.slug} ${firstPrice}`)
    }

    await writeFile(`${OUT}/tests-apob.html`, await (await get(apob.path, BROWSER_ACCEPT)).text())

    return seen.join(", ")
  })

  await check("a test page's JSON-LD prices match its text", async () => {
    const html = await (await get(apob.path, BROWSER_ACCEPT)).text()
    const text = stripped(html)
    const source = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1]
    expect(source, "no JSON-LD")
    const graph: Array<Record<string, unknown>> = JSON.parse(source!)["@graph"]
    await writeFile(`${OUT}/tests-apob.jsonld.json`, JSON.stringify(graph, null, 2))
    const product = graph.find((node) => node["@type"] === "Product")

    // SAFETY: the shape tests/build.ts writes; each field is checked below.
    const offers = product?.offers as {
      "@type": string
      lowPrice: string
      highPrice: string
      priceCurrency: string
      offers: Array<{ price?: string; priceCurrency: string; name: string }>
    }

    expect(offers?.["@type"] === "AggregateOffer" && offers.priceCurrency === "USD", "no USD AggregateOffer")
    expect(offers.lowPrice === (apob.low / 100).toFixed(2), `lowPrice ${offers.lowPrice}`)
    expect(offers.highPrice === (apob.high / 100).toFixed(2), `highPrice ${offers.highPrice}`)
    const versions = apob.test.quest.length + apob.test.labcorp.length
    expect(offers.offers.length === versions, `${offers.offers.length} offers for ${versions} versions`)

    for (const offer of offers.offers)
      expect(
        offer.price && text.includes(money(Math.round(Number(offer.price) * 100))),
        `${offer.name}: ${offer.price}`
      )

    const faq = graph.find((node) => node["@type"] === "FAQPage")
    // SAFETY: as above.
    const questions = (faq?.mainEntity as Array<{ name: string }> | undefined)?.map((q) => q.name) ?? []

    const headings = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) =>
      stripped(m[1]!).replace(/&#x27;/g, "'")
    )

    expect(questions.length === apob.questions.length, `${questions.length} FAQ questions`)

    for (const question of questions) expect(headings.includes(question), `"${question}" isn't a heading`)
    expect(
      graph.some((node) => node["@type"] === "MedicalTest"),
      "no MedicalTest"
    )

    return `${offers.offers.length} offers, ${offers.lowPrice}–${offers.highPrice} USD, ${questions.length} questions`
  })

  await check("a test page's twin has its prices, tables and setup prompt, and Accept negotiates", async () => {
    const response = await get(apob.markdown)
    const body = await response.text()
    expect(
      response.status === 200 && isMarkdown(response),
      `status ${response.status}, ${response.headers.get("content-type")}`
    )
    expect(response.headers.get("link") === `<${ORIGIN}${apob.path}>; rel="canonical"`, "no canonical Link")
    expect(body.startsWith(`# ${apob.title}\n`), "doesn't start with the title")
    expect(body.includes(apob.answer), "the answer is missing")
    expect(body.includes("| Lab | Test | Code | Card | Wallet | Results in |"), "no price table")
    expect(body.includes("| Lab | Code | Result | LOINC | Unit |"), "no results table")

    for (const version of [...apob.test.quest, ...apob.test.labcorp])
      expect(body.includes(`| ${version.code} | ${priceText(version, "card_cents")} |`), `no row for ${version.code}`)
    expect(body.includes(`\`\`\`text\n${SETUP_PROMPT}\n\`\`\``), "the setup prompt isn't fenced")
    expect(body.includes(SANDBOX_NOTICE.rest), "no sandbox notice")
    const relative = [...body.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!).filter((link) => !/^https:/.test(link))
    expect(relative.length === 0, `relative links: ${relative.join(", ")}`)

    const negotiated = await get(apob.path, "text/markdown")
    expect(isMarkdown(negotiated) && (await negotiated.text()) === body, "Accept: text/markdown isn't the twin")
    const html = await get(apob.path, BROWSER_ACCEPT)
    expect((html.headers.get("content-type") ?? "").startsWith("text/html"), "a browser doesn't get HTML")
    await writeFile(`${OUT}/tests-apob.md`, body)

    return `${response.headers.get("x-markdown-tokens")} tokens`
  })

  // Every catalog page is in llms.txt, noindex and out of the sitemap (only the homepage is indexed). The homepage links
  // the indexes and every test and panel page (its FAQ); the lab, hub and pricing pages are reached through /tests. The
  // CSV and the AI Catalog are files, not pages: no twin, never in the sitemap or the catalog's llms.txt section.
  await check("the catalog pages are in llms.txt and noindex; the homepage, footer and indexes link them", async () => {
    const [llms, full, sitemap, home] = await Promise.all(
      ["/llms.txt", "/llms-full.txt", "/sitemap.xml", "/"].map(async (path) => (await get(path)).text())
    )

    const section = llms!.split("## Blood tests and panels")[1]?.split("\n## ")[0] ?? ""

    const indexes = Object.fromEntries(
      await Promise.all(INDEX_PAGES_DATA.map(async (index) => [index.kind, await (await get(index.path)).text()]))
    )

    for (const page of CATALOG_PAGES) {
      const html = await (await get(page.path, BROWSER_ACCEPT)).text()
      const noindex = /<meta name="robots" content="noindex"\s*\/?>/.test(html)
      expect(noindex, `${page.path}: no robots noindex meta`)
      expect(section.includes(`](${ORIGIN}${page.markdown})`), `llms.txt doesn't list ${page.markdown}`)
      expect(full!.includes(`<!-- source: ${ORIGIN}${page.path} -->`), `llms-full lacks ${page.path}`)
      expect(!sitemap!.includes(`<loc>${ORIGIN}${page.path}</loc>`), `the sitemap lists ${page.path}`)
    }

    for (const path of ["/tests", "/panels", ...ENTRIES.map(pathOf)])
      expect(home!.includes(`href="${path}"`), `the homepage doesn't link ${path}`)

    for (const path of [PRICING_CSV, AI_CATALOG]) {
      expect(!sitemap!.includes(path), `the sitemap lists ${path}`)
      expect(!section.includes(path), `llms.txt's catalog section lists ${path}`)
      expect((await get(`${path}.md`)).status === 404, `${path}.md answers`)
    }

    for (const data of TEST_PAGES_DATA) {
      const index = indexes[data.entry.kind]!
      expect(index.includes(`href="${data.path}"`), `/${data.entry.kind}s doesn't link ${data.path}`)
      expect(stripped(index).includes(money(data.low)), `/${data.entry.kind}s lacks ${data.path}'s lowest price`)
    }

    const footer = /<footer[\s\S]*<\/footer>/.exec(home!)?.[0] ?? ""
    expect(footer.includes('href="/tests"') && footer.includes('href="/panels"'), "the footer doesn't link the indexes")
    expect(section.includes(apob.description), "llms.txt's ApoB line lacks its prices")

    return `${CATALOG_PAGES.length} pages, noindex`
  })

  for (const device of ["desktop", "phone"] as const)
    await check(
      `the ApoB page at ${device}: no errors under its CSP, no sideways scroll, copy works`,
      async (shots) => {
        const context = await plain.newContext({
          ...VIEWPORTS[device],
          permissions: ["clipboard-read", "clipboard-write"]
        })

        const page = await context.newPage()
        const errors: Array<string> = []
        page.on("pageerror", (error) => errors.push(error.message))
        page.on("console", (message) => message.type() === "error" && errors.push(message.text()))
        page.on("response", (r) => r.status() >= 400 && errors.push(`${r.url()}: ${r.status()}`))
        await page.goto(PREVIEW + apob.path, { waitUntil: "networkidle" })
        await page.evaluate(() => document.fonts.ready)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        await page.screenshot({ path: `${OUT}/tests-apob-${device}.png`, fullPage: true })
        shots.push(`tests-apob-${device}.png`)
        await page.click("[data-copy]")
        await page.waitForTimeout(200)
        const clipboard = await page.evaluate(() => navigator.clipboard.readText())
        const label = await page.textContent("[data-copy]")
        await context.close()
        expect(errors.length === 0, errors.join("\n"))
        expect(overflow <= 0, `scrolls sideways by ${overflow}px`)
        expect(clipboard === SETUP_PROMPT, `clipboard: ${clipboard}`)
        expect(label === "Copied", `the button reads ${label}`)

        return undefined
      }
    )

  await check("/tests, /panels and a panel page render under the CSP without errors", async (shots) => {
    for (const [path, device] of [
      ["/tests", "desktop"],
      ["/panels", "phone"],
      ["/panels/cmp", "desktop"]
    ] as const) {
      const context = await plain.newContext(VIEWPORTS[device])
      const page = await context.newPage()
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      page.on("console", (message) => message.type() === "error" && errors.push(message.text()))
      page.on("response", (r) => r.status() >= 400 && errors.push(`${r.url()}: ${r.status()}`))
      await page.goto(PREVIEW + path, { waitUntil: "networkidle" })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      const file = `${path.slice(1).replace(/\//g, "-")}-${device}.png`
      await page.screenshot({ path: `${OUT}/${file}`, fullPage: true })
      shots.push(file)
      await context.close()
      expect(errors.length === 0, `${path}: ${errors.join("\n")}`)
      expect(overflow <= 0, `${path}: scrolls sideways by ${overflow}px`)
    }

    return undefined
  })
  // A page shorter than two viewports can't be scrolled a full one down, so it sends no scrolled.
  await check("the catalog pages add pa.js after hydration and send scrolled and prompt_copied", async () => {
    const seen: Array<string> = []

    for (const path of ["/tests/apob", "/tests", "/panels"]) {
      const html = await (await fetch(PREVIEW + path)).text()
      expect(!/<script[^>]+api\.pirsch\.io/.test(html), `${path} loads pa.js before it hydrates`)

      const context = await plain.newContext({
        ...VIEWPORTS.desktop,
        permissions: ["clipboard-read", "clipboard-write"]
      })

      const page = await context.newPage()
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      page.on("console", (message) => message.type() === "error" && errors.push(message.text()))
      await page.route("https://api.pirsch.io/pa.js", (route) =>
        route.fulfill({ status: 200, contentType: "text/javascript", body: PA_JS })
      )
      await page.goto(PREVIEW + path, { waitUntil: "networkidle" })
      await page.waitForFunction(() => window.pirsch)
      const code = await page.evaluate(() => document.querySelector<HTMLScriptElement>("script#pianjs")?.dataset.code)
      const copies = await page.locator("[data-copy]").count()

      if (copies > 0) await page.locator("[data-copy]").first().click()
      const tall = await page.evaluate(() => document.documentElement.scrollHeight >= 2 * window.innerHeight)
      await page.mouse.wheel(0, await page.evaluate(() => document.documentElement.scrollHeight))
      await page.waitForTimeout(500)
      const events = await pirschEvents(page)
      await context.close()

      const expected: Array<PirschEvent> = [
        ...(copies > 0 ? [{ name: "prompt_copied", meta: { where: "catalog" } }] : []),
        ...(tall ? [{ name: "scrolled", meta: { path } }] : [])
      ]

      expect(code === PIRSCH_CODE, `${path}: pa.js's code ${code}`)
      expect(JSON.stringify(events) === JSON.stringify(expected), `${path}: events ${JSON.stringify(events)}`)
      expect(errors.length === 0, `${path}: ${errors.join("\n")}`)
      seen.push(`${path}: ${events.map((e) => e.name).join(", ") || "none (short page)"}`)
    }

    return seen.join("; ")
  })

  // ── the catalog's lab, hub and pricing pages, the CSV and the server card ──

  const LABS: ReadonlyArray<Lab> = ["quest", "labcorp"]

  const questPage = LAB_PAGES.find((page) => page.lab === "quest")!
  const heartPage = HUB_PAGES.find((page) => page.hub === "heart")!
  // The last test in the list: one the catalog grew by, on the same template as ApoB's.
  const newest = TEST_PAGES_DATA.filter((data) => data.entry.kind === "test").at(-1)!
  const NEW_PAGES = [...LAB_PAGES, ...HUB_PAGES, PRICING_PAGE, newest]

  const fileOf = (path: string) => path.slice(1).replace(/\//g, "-") || "index"

  /** The entry's lowest card price across a lab's versions, in cents; undefined where that lab prices none. */
  const lowestCard = (slug: string, lab: Lab) => {
    const lows = (CATALOG.tests[slug]?.[lab] ?? []).flatMap((version) => spread(version, "card_cents")?.low ?? [])

    return lows.length === 0 ? undefined : Math.min(...lows)
  }

  const html200 = async (path: string) => {
    const response = await get(path, BROWSER_ACCEPT)
    expect(response.status === 200, `${path}: status ${response.status}`)

    return response.text()
  }

  /** The table rows (`<tr>…</tr>`) of the raw HTML, and the first that links `path`. */
  const rowsOf = (html: string) => html.match(/<tr\b[\s\S]*?<\/tr>/g) ?? []

  const rowLinking = (html: string, path: string) => rowsOf(html).find((row) => row.includes(`href="${path}"`))

  const anchorsOf = (html: string) =>
    [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((match) => ({
      href: /\bhref="([^"]*)"/.exec(match[1]!)?.[1] ?? "",
      text: stripped(match[2]!)
    }))

  const headingOf = (html: string) => stripped(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "")

  // The JSON-LD the pages write (src/head.ts), loosely: only the fields the checks read are named.
  type LdItem = string | { "@id"?: string; url?: string; name?: string }

  type LdNode = {
    "@type"?: string
    "@graph"?: Array<LdNode>
    name?: string
    url?: string
    item?: LdItem
    mainEntity?: Array<{ name: string; acceptedAnswer: { text: string } }>
    itemListElement?: Array<LdNode>
    distribution?: LdNode | Array<LdNode>
    contentUrl?: string
    encodingFormat?: string
    [key: string]: unknown
  }

  /** Every node of every `<script type="application/ld+json">` in the raw HTML, @graphs flattened. */
  const ldNodes = (html: string): Array<LdNode> =>
    [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((match) => {
      const json: LdNode | Array<LdNode> = JSON.parse(match[1]!)

      return (Array.isArray(json) ? json : [json]).flatMap((node) => node["@graph"] ?? [node])
    })

  const ldOfType = (nodes: Array<LdNode>, type: string) => nodes.find((node) => node["@type"] === type)

  const itemUrl = (item: LdItem | undefined) => (typeof item === "string" ? item : (item?.["@id"] ?? item?.url))

  /** A BreadcrumbList's trail: each crumb's name and URL (the current page's may have none). */
  const crumbsOf = (nodes: Array<LdNode>) =>
    (ldOfType(nodes, "BreadcrumbList")?.itemListElement ?? []).map((crumb) => ({
      name: crumb.name ?? (typeof crumb.item === "object" ? crumb.item.name : undefined) ?? "",
      url: itemUrl(crumb.item)
    }))

  const PRICE_KEYS = new Set(["price", "lowPrice", "highPrice", "minPrice", "maxPrice"])

  const ldPrices = (value: unknown): Array<string> =>
    Array.isArray(value)
      ? value.flatMap(ldPrices)
      : value !== null && typeof value === "object"
        ? Object.entries(value).flatMap(([key, field]) =>
            PRICE_KEYS.has(key) && (typeof field === "string" || typeof field === "number")
              ? [String(field)]
              : ldPrices(field)
          )
        : []

  /** An absolute bloodwork.sh URL as the page's own links write it ("/tests/apob"). */
  const pathOfUrl = (url: string) => (url.startsWith(ORIGIN) ? url.slice(ORIGIN.length) || "/" : url)

  const links = (html: string, url: string) =>
    html.includes(`href="${url}"`) || html.includes(`href="${pathOfUrl(url)}"`)

  // The page's JSON-LD says only what a reader sees: every FAQ question and answer verbatim in its rendered text, every
  // price as "$<price>", every breadcrumb a link (by its URL, with its name; one without a URL, the current page, at
  // least shown), every ItemList URL linked. Writes the page's JSON-LD to OUT.
  const checkJsonLd = async (path: string) => {
    const html = await html200(path)
    const nodes = ldNodes(html)
    await writeFile(`${OUT}/${fileOf(path)}.jsonld.json`, JSON.stringify(nodes, null, 2))
    const { page } = await open(plain, VIEWPORTS.desktop, path)
    const visible = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ")
    await page.context().close()
    const flat = (text: string) => text.replace(/\s+/g, " ").trim()
    const anchors = anchorsOf(html)
    let facts = 0

    for (const node of nodes) {
      if (node["@type"] === "FAQPage")
        for (const { name, acceptedAnswer } of node.mainEntity ?? []) {
          expect(visible.includes(flat(name)), `${path}: the FAQ question "${name}" isn't on the page`)
          expect(visible.includes(flat(acceptedAnswer.text)), `${path}: "${name}"'s answer isn't on the page verbatim`)
          facts += 2
        }

      if (node["@type"] === "BreadcrumbList")
        for (const { name, url } of crumbsOf([node])) {
          expect(
            url === undefined
              ? visible.includes(flat(name))
              : anchors.some((a) => (a.href === url || a.href === pathOfUrl(url)) && a.text === flat(name)),
            `${path}: the breadcrumb "${name}" (${url ?? "no URL"}) isn't a visible link`
          )
          facts += 1
        }

      if (node["@type"] === "ItemList")
        for (const element of node.itemListElement ?? []) {
          const url = element.url ?? itemUrl(element.item)
          expect(url && links(html, url), `${path}: the ItemList's ${url} isn't linked`)
          facts += 1
        }
    }

    for (const price of ldPrices(nodes)) {
      expect(
        visible.includes(money(Math.round(Number(price) * 100))),
        `${path}: the JSON-LD's price ${price} isn't shown`
      )
      facts += 1
    }

    return { html, nodes, facts }
  }

  await check(`the catalog has at least 35 entries, and every catalog page and its twin answer`, async () => {
    expect(ENTRIES.length >= 35, `${ENTRIES.length} entries`)

    for (const page of CATALOG_PAGES) {
      await html200(page.path)
      const twin = await get(page.markdown)
      expect(twin.status === 200 && isMarkdown(twin), `${page.markdown}: status ${twin.status}`)
    }

    return `${ENTRIES.length} entries, ${CATALOG_PAGES.length} pages`
  })

  await check("every test and panel page has its breadcrumbs: Home, its index, the page", async () => {
    for (const data of TEST_PAGES_DATA) {
      const html = await html200(data.path)
      const crumbs = crumbsOf(ldNodes(html))

      const index =
        data.entry.kind === "test" ? { name: "Blood tests", path: "/tests" } : { name: "Blood panels", path: "/panels" }

      const anchors = anchorsOf(html)
      expect(crumbs.length === 3, `${data.path}: ${crumbs.length} crumbs`)
      expect(
        crumbs[0]!.name === "Home" && crumbs[0]!.url === `${ORIGIN}/`,
        `${data.path}: first crumb ${JSON.stringify(crumbs[0])}`
      )
      expect(
        crumbs[1]!.name === index.name && crumbs[1]!.url === `${ORIGIN}${index.path}`,
        `${data.path}: second crumb ${JSON.stringify(crumbs[1])}`
      )
      expect(
        crumbs[2]!.name && (crumbs[2]!.url ?? data.url) === data.url,
        `${data.path}: last crumb ${JSON.stringify(crumbs[2])}`
      )
      expect(
        anchors.some((a) => a.href === "/" && a.text === "Home") &&
          anchors.some((a) => a.href === index.path && a.text === index.name),
        `${data.path}: no visible breadcrumb trail`
      )
    }

    return `${TEST_PAGES_DATA.length} pages`
  })

  for (const lab of LAB_PAGES)
    await check(`${lab.path} lists every entry ${LAB_NAMES[lab.lab]} runs, with its codes and card price`, async () => {
      const html = await html200(lab.path)
      const text = stripped(html)
      const listed = ENTRIES.filter((entry) => (CATALOG.tests[entry.slug]?.[lab.lab].length ?? 0) > 0)
      expect(headingOf(html).includes(LAB_NAMES[lab.lab]), `the h1 reads "${headingOf(html)}"`)

      for (const entry of listed) {
        const row = rowLinking(html, pathOf(entry))
        expect(row, `no row links ${pathOf(entry)}`)
        const cells = stripped(row!)

        for (const version of CATALOG.tests[entry.slug]![lab.lab])
          expect(cells.includes(version.code), `${pathOf(entry)}'s row lacks code ${version.code}`)
        const low = lowestCard(entry.slug, lab.lab)
        expect(low === undefined || cells.includes(money(low)), `${pathOf(entry)}'s row lacks ${low && money(low)}`)
      }

      expect(/\b18\b/.test(text), "no age line (18 and over)")
      expect(/New York, New Jersey (and|or) Rhode Island/.test(text), "no who-can-order line")
      expect(
        /<[^>]*\bdata-prompt\b[^>]*>[\s\S]{0,400}?https:\/\/bloodwork\.sh\/llms\.txt/.test(html),
        "no [data-prompt] with the setup prompt"
      )
      expect(text.includes(`Prices checked ${CATALOG.checked}`), "no checked date")
      expect(text.includes(SANDBOX_NOTICE.rest), "no sandbox notice")
      const types = ldNodes(html).map((node) => node["@type"])
      expect(types.includes("BreadcrumbList") && types.includes("FAQPage"), `JSON-LD: ${types.join(", ")}`)

      return `${listed.length} rows`
    })

  await check(
    "/pricing lists every test and panel's card and wallet prices, says they're estimates, links the CSV",
    async () => {
      const html = await html200(PRICING_PAGE.path)
      const text = stripped(html)
      let prices = 0

      for (const entry of ENTRIES) {
        expect(html.includes(`href="${pathOf(entry)}"`), `doesn't link ${pathOf(entry)}`)

        for (const lab of LABS)
          for (const version of CATALOG.tests[entry.slug]?.[lab] ?? []) {
            if (version.prices.length === 0) continue

            for (const key of ["card_cents", "wallet_cents"] as const) {
              expect(
                text.includes(priceText(version, key)),
                `${entry.slug} ${LAB_NAMES[lab]} ${version.code}: no ${priceText(version, key)}`
              )
              prices += 1
            }
          }
      }

      expect(
        text.split(/(?<=[.!?]) /).some((sentence) => /estimate/i.test(sentence) && /\bstates?\b/i.test(sentence)),
        "no sentence saying the prices are estimates that vary by state"
      )
      expect(/<a\b[^>]*\bhref="\/pricing\.csv"/.test(html), "no link to /pricing.csv")

      const nodes = ldNodes(html)
      const dataset = ldOfType(nodes, "Dataset")
      const distribution = [dataset?.distribution ?? []].flat()
      expect(
        distribution.some(
          (download) =>
            download["@type"] === "DataDownload" &&
            download.contentUrl === `${ORIGIN}${PRICING_CSV}` &&
            download.encodingFormat === "text/csv"
        ),
        `no Dataset with the CSV as a DataDownload: ${JSON.stringify(dataset)}`
      )
      expect(ldOfType(nodes, "BreadcrumbList"), "no BreadcrumbList")

      return `${prices} prices`
    }
  )

  // A minimal CSV reader (RFC 4180: quoted fields, doubled quotes inside them).
  const parseCsv = (text: string) => {
    const rows: Array<Array<string>> = []
    let row: Array<string> = []
    let field = ""
    let quoted = false

    for (let i = 0; i < text.length; i++) {
      const char = text[i]!

      if (quoted) {
        if (char !== '"') field += char
        else if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else if (char === '"') quoted = true
      else if (char === ",") {
        row.push(field)
        field = ""
      } else if (char === "\n") {
        row.push(field.replace(/\r$/, ""))
        rows.push(row)
        row = []
        field = ""
      } else field += char
    }

    if (field !== "" || row.length > 0) rows.push([...row, field])

    return rows
  }

  await check("/pricing.csv has a row per entry, lab version and state, each price the snapshot's", async () => {
    const response = await get(PRICING_CSV)
    const body = await response.text()
    await writeFile(`${OUT}/pricing.csv`, body)
    expect(response.status === 200, `status ${response.status}`)
    expect(
      (response.headers.get("content-type") ?? "").startsWith("text/csv"),
      `${response.headers.get("content-type")}`
    )
    const [header, ...rows] = parseCsv(body)
    expect(header?.join(",") === "kind,slug,name,lab,code,version,state,card_usd,wallet_usd", `header ${header}`)

    const expected = new Set(
      ENTRIES.flatMap((entry) =>
        LABS.flatMap((lab) =>
          (CATALOG.tests[entry.slug]?.[lab] ?? []).flatMap((version) =>
            version.prices.flatMap((price) =>
              price.states.map((state) => `${entry.slug}|${lab}|${version.code}|${state}`)
            )
          )
        )
      )
    )

    const seen = new Set<string>()

    for (const row of rows) {
      const [kind, slug, , labName, code, versionName, state, card, wallet] = row
      const lab = LABS.find((l) => l === labName?.toLowerCase())
      const key = `${slug}|${lab}|${code}|${state}`
      expect(row.length === 9, `${row.join(",")}: ${row.length} fields`)
      expect(!seen.has(key), `${key} twice`)
      seen.add(key)
      expect(expected.has(key), `${key} isn't in the snapshot`)
      const entry = ENTRIES.find((e) => e.slug === slug)!
      const version = CATALOG.tests[entry.slug]![lab!].find((v) => v.code === code)!
      const price = version.prices.find((p) => p.states.includes(state!))!
      expect(kind === entry.kind, `${key}: kind ${kind}`)
      expect(versionName === version.name, `${key}: version ${versionName}, not ${version.name}`)
      expect(card === (price.card_cents / 100).toFixed(2), `${key}: card ${card}, not ${price.card_cents}¢`)
      expect(wallet === (price.wallet_cents / 100).toFixed(2), `${key}: wallet ${wallet}, not ${price.wallet_cents}¢`)
    }

    expect(seen.size === expected.size, `${seen.size} rows, the snapshot implies ${expected.size}`)

    return `${rows.length} rows`
  })

  for (const hub of HUB_PAGES)
    await check(
      `${hub.path}: a matrix of exactly its entries, a guide under it, its breadcrumbs and ItemList`,
      async () => {
        const members = ENTRIES.filter((entry) => entry.hubs.includes(hub.hub))
        expect(members.length >= 3, `${members.length} entries`)
        const html = await html200(hub.path)
        const rows = rowsOf(html)

        for (const entry of members) {
          const row = rowLinking(html, pathOf(entry))
          expect(row, `no row links ${pathOf(entry)}`)

          for (const lab of LABS) {
            const low = lowestCard(entry.slug, lab)
            expect(
              low === undefined || stripped(row!).includes(money(low)),
              `${pathOf(entry)}'s row lacks ${LAB_NAMES[lab]}'s ${low && money(low)}`
            )
          }
        }

        for (const entry of ENTRIES.filter((e) => !members.includes(e)))
          expect(
            !rows.some((row) => row.includes(`href="${pathOf(entry)}"`)),
            `a row links ${pathOf(entry)}, not in the hub`
          )

        const guide = html.slice(html.lastIndexOf("</table>"))

        const questions = [...guide.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/g)].filter((m) =>
          stripped(m[1]!).endsWith("?")
        )

        expect(html.includes("</table>") && questions.length > 0, "no guide with question headings under the matrix")

        const nodes = ldNodes(html)
        const crumbs = crumbsOf(nodes)
        expect(
          crumbs.length === 3 &&
            crumbs[0]!.name === "Home" &&
            crumbs[1]!.name === "Blood tests" &&
            crumbs[1]!.url === `${ORIGIN}/tests` &&
            (crumbs[2]!.url ?? `${ORIGIN}${hub.path}`) === `${ORIGIN}${hub.path}`,
          `crumbs ${JSON.stringify(crumbs)}`
        )
        const listed = (ldOfType(nodes, "ItemList")?.itemListElement ?? []).map((e) => e.url ?? itemUrl(e.item)).sort()
        const wanted = members.map((entry) => `${ORIGIN}${pathOf(entry)}`).sort()
        expect(JSON.stringify(listed) === JSON.stringify(wanted), `ItemList ${listed.join(", ")}`)
        expect(ldOfType(nodes, "FAQPage"), "no FAQPage")

        return `${members.length} entries: ${members.map((entry) => entry.slug).join(", ")}`
      }
    )

  // /tests lists the tests and /panels the panels, so no two indexes repeat the same rows.
  await check(
    "/tests links the hubs, every test page, /panels, /pricing and both lab pages, and no panel",
    async () => {
      const html = await html200("/tests")
      const tests = ENTRIES.filter((entry) => entry.kind === "test")
      const panels = ENTRIES.filter((entry) => entry.kind === "panel")

      const wanted = [...HUB_PAGES, ...LAB_PAGES, PRICING_PAGE]
        .map((page) => page.path)
        .concat("/panels", tests.map(pathOf))

      const tables = (html.match(/<table\b[\s\S]*?<\/table>/g) ?? []).join("")
      const listed = panels.map(pathOf).filter((path) => tables.includes(`href="${path}"`))
      expect(listed.length === 0, `/tests lists the panels ${listed.join(", ")}`)
      const missing = wanted.filter((path) => !anchorsOf(html).some((a) => a.href === path))
      expect(missing.length === 0, `no link to ${missing.join(", ")}`)

      return `${wanted.length} links`
    }
  )

  // Under each index's own table: Junction's whole catalog (markers.json), split the same way.
  await check("/tests and /panels each list every test or panel of the labs' catalog, with its code", async () => {
    const seen: Array<string> = []

    for (const kind of ["test", "panel"] as const) {
      const markers = markersOf(kind)
      const html = await html200(`/${kind}s`)
      const catalog = /<section id="catalog"[\s\S]*?<\/section>/.exec(html)?.[0] ?? ""
      const rows = catalog.match(/<tr\b/g)?.length ?? 0
      expect(markers.length > 500, `markers.json has only ${markers.length} ${kind}s`)
      expect(rows === markers.length + 1, `/${kind}s lists ${rows - 1} of ${markers.length} ${kind}s`)
      const missing = markers.filter((marker) => !catalog.includes(`>${marker.code}<`))
      expect(missing.length === 0, `/${kind}s is missing the codes ${missing.slice(0, 5).map((m) => m.code)}`)
      seen.push(`${markers.length} ${kind}s`)
    }

    return seen.join(", ")
  })

  await check(
    "the AI Catalog points at the MCP host's /server-card, which answers the registry entry as a Server Card",
    async () => {
      const server = await Bun.file(new URL("../apps/bloodwork/server.json", import.meta.url).pathname).json()
      const listed = await get(AI_CATALOG)
      expect(listed.status === 200, `${AI_CATALOG}: status ${listed.status}`)
      expect(
        listed.headers.get("content-type") === "application/ai-catalog+json",
        `${AI_CATALOG}: ${listed.headers.get("content-type")}`
      )
      expect(listed.headers.get("access-control-allow-origin") === "*", `${AI_CATALOG}: no open CORS`)
      const catalog: { entries: Array<Record<string, unknown>> } = await listed.json()
      await writeFile(`${OUT}/ai-catalog.json`, JSON.stringify(catalog, null, 2))
      const [entry] = catalog.entries
      expect(catalog.entries.length === 1 && entry !== undefined, `${catalog.entries.length} entries`)
      expect(entry!.type === "application/mcp-server-card+json", `the entry's type is ${entry!.type}`)
      expect(entry!.url === `${MCP_URL}/server-card`, `the entry's url is ${entry!.url}`)

      const cardOnMcpHost = `${PREVIEW.replace("localhost", "mcp.localhost")}/server-card`
      const response = await fetch(cardOnMcpHost, { headers: { Accept: "application/mcp-server-card+json" } })
      expect(response.status === 200, `/server-card: status ${response.status}`)
      expect(
        response.headers.get("content-type") === "application/mcp-server-card+json",
        `/server-card: ${response.headers.get("content-type")}`
      )
      expect(response.headers.get("access-control-allow-origin") === "*", "/server-card: no open CORS")
      expect(response.headers.get("cache-control") === "public, max-age=3600", "/server-card: not cached an hour")
      const etag = response.headers.get("etag")
      expect(etag, "/server-card: no ETag")
      const card: Record<string, unknown> = await response.json()
      await writeFile(`${OUT}/server-card.json`, JSON.stringify(card, null, 2))
      expect(card.name === "sh.bloodwork/mcp", `name ${card.name}`)
      expect(card.description === server.description, `description ${card.description}`)
      expect(card.version === server.version, `version ${card.version}`)
      expect(
        JSON.stringify(card.remotes) === JSON.stringify([{ type: "streamable-http", url: MCP_URL }]),
        `remotes ${JSON.stringify(card.remotes)}`
      )
      const again = await fetch(cardOnMcpHost, { headers: { "If-None-Match": etag! } })
      expect(again.status === 304, `/server-card with its ETag: status ${again.status}`)

      return `${entry!.identifier} → ${entry!.url}`
    }
  )

  for (const page of NEW_PAGES)
    await check(`${page.path}'s twin has its heading and table prices, and Accept negotiates it`, async () => {
      const response = await get(page.markdown)
      const body = await response.text()
      expect(
        response.status === 200 && isMarkdown(response),
        `${page.markdown}: status ${response.status}, ${response.headers.get("content-type")}`
      )
      const negotiated = await get(page.path, "text/markdown")
      expect(isMarkdown(negotiated) && (await negotiated.text()) === body, "Accept: text/markdown isn't the twin")

      const html = await get(page.path, BROWSER_ACCEPT)
      const source = await html.text()
      expect(
        html.headers.get("link") === `<${page.markdown}>; rel="alternate"; type="text/markdown"`,
        `Link ${html.headers.get("link")}`
      )
      expect(
        (source.match(/<link\b[^>]*>/g) ?? []).some(
          (tag) =>
            tag.includes('rel="alternate"') &&
            tag.includes('type="text/markdown"') &&
            tag.includes(`href="${page.markdown}"`)
        ),
        "the head doesn't link the twin"
      )

      const squash = (text: string) => text.replace(/\s+/g, "")
      const heading = headingOf(source)
      expect(heading && squash(body).includes(squash(heading)), `the twin lacks the h1 "${heading}"`)
      const tables = stripped((source.match(/<table\b[\s\S]*?<\/table>/g) ?? []).join(" "))
      const prices = [...new Set(tables.match(/\$[\d,]+\.\d{2}/g) ?? [])]
      expect(prices.length > 0, "no prices in the page's tables")
      const missing = prices.filter((price) => !body.includes(price))
      expect(missing.length === 0, `the twin lacks ${missing.join(", ")}`)
      await writeFile(`${OUT}/${fileOf(page.path)}.md`, body)

      return `${prices.length} prices, ${response.headers.get("x-markdown-tokens")} tokens`
    })

  for (const path of [...NEW_PAGES.map((page) => page.path), apob.path, "/panels/cmp"])
    await check(`${path}'s JSON-LD says only what its page shows`, async () => {
      const { nodes, facts } = await checkJsonLd(path)

      return `${nodes.map((node) => node["@type"]).join(", ")}; ${facts} facts`
    })

  // The table pages may weigh more than the homepage (40,000 bytes gzipped), within the same first paint.
  for (const path of [questPage.path, PRICING_PAGE.path, heartPage.path, apob.path])
    await check(`${path}: the first paint waits on no stylesheet, within its budget, and nothing shifts`, () =>
      firstPaintWithin(path, 40_000)
    )

  for (const page of NEW_PAGES)
    await check(
      `${page.path} renders under the CSP without errors, desktop and phone, no sideways scroll`,
      async (shots) => {
        for (const device of ["desktop", "phone"] as const) {
          const { page: tab, errors } = await open(plain, VIEWPORTS[device], page.path)
          const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
          await shoot(tab, `${fileOf(page.path)}-${device}.png`, shots, true)
          await tab.context().close()
          expect(errors.length === 0, `${device}: ${errors.join("\n")}`)
          expect(overflow <= 0, `${device}: scrolls sideways by ${overflow}px`)
        }

        return undefined
      }
    )

  // ── the comparisons, the articles and the test pages' retest sections ──

  const compareIndex = GUIDE_PAGES.find((page) => page.path === "/compare")!
  const guidesIndex = GUIDE_PAGES.find((page) => page.path === "/guides")!
  const decodeAmp = (text: string) => text.replace(/&amp;/g, "&")
  const SOURCE_URLS = new Set(Object.values(SOURCES).map((source) => source.url))

  // Every price of ours a page may show: each lab version's card and wallet price in each state, from catalog.json.
  const OUR_PRICES = new Set(
    Object.values(CATALOG.tests).flatMap((test) =>
      [...test.quest, ...test.labcorp].flatMap((version) =>
        version.prices.flatMap((price) => [money(price.card_cents), money(price.wallet_cents)])
      )
    )
  )

  const mainOf = (html: string) => /<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? ""

  // A dollar amount in a page's <main> is either inside a link to its cited source or one of catalog.json's prices.
  const uncitedPrices = (html: string) => {
    const withoutCited = mainOf(html).replace(/<a\b([^>]*)>[\s\S]*?<\/a>/g, (anchor, attributes: string) =>
      SOURCE_URLS.has(decodeAmp(/\bhref="([^"]*)"/.exec(attributes)?.[1] ?? "")) ? " " : anchor
    )

    return (stripped(withoutCited).match(/\$[\d,]+(?:\.\d{2})?/g) ?? []).filter((price) => !OUR_PRICES.has(price))
  }

  // The indexes link their pages and the footer links the indexes. Code in prose: a fenced block is a <pre> with its
  // language, fenced in the twin; a `span` is <code>, and backticks in the twin.
  await check(
    `the ${COMPARISON_PAGES.length} comparisons, ${ARTICLE_PAGES.length} articles and their indexes answer, with twins, listed in llms.txt, noindex`,
    async () => {
      expect(COMPARISON_PAGES.length === 10, `${COMPARISON_PAGES.length} comparisons`)
      expect(ARTICLE_PAGES.length === 28, `${ARTICLE_PAGES.length} articles`)

      const [llms, full, sitemap] = await Promise.all(
        ["/llms.txt", "/llms-full.txt", "/sitemap.xml"].map(async (path) => (await get(path)).text())
      )

      for (const page of GUIDE_PAGES) {
        const html = await html200(page.path)
        const text = stripped(html)
        const noindex = /<meta name="robots" content="noindex"\s*\/?>/.test(html)
        expect(noindex, `${page.path}: no robots noindex meta`)
        expect(llms!.includes(`](${ORIGIN}${page.markdown})`), `llms.txt doesn't list ${page.markdown}`)
        expect(full!.includes(`<!-- source: ${ORIGIN}${page.path} -->`), `llms-full lacks ${page.path}`)
        expect(!sitemap!.includes(`<loc>${ORIGIN}${page.path}</loc>`), `the sitemap lists ${page.path}`)
        expect(text.includes(SETUP_PROMPT), `${page.path}: no setup prompt`)
        expect(text.includes("New York, New Jersey and Rhode Island"), `${page.path}: no who-can-order line`)
        expect(text.includes(SANDBOX_NOTICE.rest), `${page.path}: no sandbox notice`)

        const twin = await get(page.markdown)
        const body = await twin.text()
        expect(twin.status === 200 && isMarkdown(twin), `${page.markdown}: status ${twin.status}`)
        expect(
          twin.headers.get("link") === `<${ORIGIN}${page.path}>; rel="canonical"`,
          `${page.markdown}: no canonical`
        )
        expect(body.includes(`\`\`\`text\n${SETUP_PROMPT}\n\`\`\``), `${page.markdown}: the setup prompt isn't fenced`)
        const squash = (value: string) => value.replace(/\s+/g, "")
        expect(squash(body).includes(squash(headingOf(html))), `${page.markdown} lacks the h1`)

        const relative = [...body.matchAll(/\]\(([^)\s]+)\)/g)]
          .map((m) => m[1]!)
          .filter((link) => !/^https:/.test(link))

        expect(relative.length === 0, `${page.markdown}: relative links ${relative.join(", ")}`)
        const negotiated = await get(page.path, "text/markdown")
        expect(isMarkdown(negotiated) && (await negotiated.text()) === body, `${page.path}: Accept isn't the twin`)
        await writeFile(`${OUT}/${fileOf(page.path)}.md`, body)
      }

      for (const [index, pages] of [
        [compareIndex, COMPARISON_PAGES],
        [guidesIndex, ARTICLE_PAGES]
      ] as const) {
        const anchors = anchorsOf(await html200(index.path))
        const missing = pages.filter((page) => !anchors.some((a) => a.href === page.path))
        expect(missing.length === 0, `${index.path} doesn't link ${missing.map((page) => page.path).join(", ")}`)
      }

      const footer = /<footer[\s\S]*<\/footer>/.exec(await html200("/"))?.[0] ?? ""
      expect(footer.includes('href="/compare"') && footer.includes('href="/guides"'), "the footer doesn't link them")

      for (const path of ["/guides/pay-for-blood-test-x402", "/guides/pay-for-blood-test-mpp"]) {
        const main = /<article\b[\s\S]*<\/article>/.exec(await html200(path))?.[0] ?? ""
        const twin = await (await get(`${path}.md`)).text()
        const lang = /<pre data-lang="([a-z]+)"/.exec(main)?.[1]
        expect(lang !== undefined, `${path}: no fenced code block`)
        expect(new RegExp(`\`\`\`${lang}\n`).test(twin), `${path}.md: its ${lang} block isn't fenced`)
        const span = /<code[^>]*>([^<]+)<\/code>/.exec(main.replace(/<pre[\s\S]*?<\/pre>/g, ""))?.[1]
        expect(
          span !== undefined && twin.includes(`\`${decodeAmp(span)}\``),
          `${path}: no inline code, or not in its twin`
        )
      }

      return `${GUIDE_PAGES.length} pages, noindex`
    }
  )

  // The about page: every H2 a question, its FAQPage those questions with the text under each (checkJsonLd: verbatim
  // on the page), the organization, a twin and llms.txt's line; every footer link answers; and a guide's `{setup}` block
  // is the homepage's setup component (prompt and client chips), in its ordering section.
  await check(
    "/about answers its questions in its FAQPage, the guides carry the setup component, and every footer link answers",
    async () => {
      const { html, nodes, facts } = await checkJsonLd(ABOUT_PAGE.path)

      const h2s = [
        ...(/<article\b[\s\S]*<\/article>/.exec(html)?.[0] ?? "").matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)
      ].map((match) => stripped(match[1]!))

      const faq = ldOfType(nodes, "FAQPage")?.mainEntity?.map((question) => question.name) ?? []
      expect(h2s.length >= 5 && h2s.every((h2) => h2.endsWith("?")), `/about's H2s: ${h2s.join(" | ")}`)
      expect(faq.join("|") === h2s.join("|"), `/about's FAQPage isn't its H2s: ${faq.join(" | ")}`)
      expect(ldOfType(nodes, "Organization") && ldOfType(nodes, "AboutPage"), "/about: no Organization or AboutPage")
      expect(stripped(html).includes(SETUP_PROMPT), "/about: no setup prompt")
      expect(uncitedPrices(html).length === 0, `/about: uncited prices ${uncitedPrices(html).join(", ")}`)

      const twin = await get(ABOUT_PAGE.markdown)
      expect(twin.status === 200 && isMarkdown(twin), `${ABOUT_PAGE.markdown}: status ${twin.status}`)
      await writeFile(`${OUT}/about.md`, await twin.text())
      const llms = await (await get("/llms.txt")).text()
      expect(llms.includes(`](${ORIGIN}${ABOUT_PAGE.markdown})`), "llms.txt doesn't list /about.md")

      const footer = /<footer\b[\s\S]*?<\/footer>/.exec(await html200("/"))?.[0] ?? ""
      const hrefs = [...new Set(anchorsOf(footer).map((a) => a.href))].filter((href) => href.startsWith("/"))
      expect(hrefs.includes("/about") && hrefs.length >= 50, `the footer links ${hrefs.length} pages`)

      for (const href of hrefs) {
        const response = await get(href, BROWSER_ACCEPT)
        expect(response.status === 200, `the footer's ${href}: status ${response.status}`)
      }

      for (const path of ["/about", "/guides/labcorp-alternatives", "/guides/quest-alternatives"]) {
        const article = /<article\b[\s\S]*<\/article>/.exec(await html200(path))?.[0] ?? ""
        expect(article.includes("data-copy-prompt") && article.includes(SETUP_PROMPT), `${path}: no setup component`)
      }

      return `${faq.length} questions, ${facts} JSON-LD facts shown; ${hrefs.length} footer links answer`
    }
  )

  // An index's last crumb is its short name (as /tests's is "Blood tests"), a page's its h1. An article's JSON-LD: its
  // headline the h1, its date shown, every citation linked on the page.
  await check("every comparison and article page has its breadcrumbs and JSON-LD equal to what it shows", async () => {
    const seen: Array<string> = []

    for (const page of GUIDE_PAGES) {
      const { html, nodes, facts } = await checkJsonLd(page.path)
      const crumbs = crumbsOf(nodes)
      const heading = headingOf(html)
      const anchors = anchorsOf(html)

      const trail =
        page === compareIndex || page === guidesIndex
          ? []
          : [page.path.startsWith("/compare") ? compareIndex : guidesIndex]

      const names = new Map([
        ["/compare", "Comparisons"],
        ["/guides", "Guides"]
      ])

      expect(crumbs.length === trail.length + 2, `${page.path}: ${crumbs.length} crumbs`)
      expect(crumbs[0]?.name === "Home" && crumbs[0]?.url === `${ORIGIN}/`, `${page.path}: first crumb`)

      for (const [at, step] of trail.entries())
        expect(
          crumbs[at + 1]?.url === `${ORIGIN}${step.path}` &&
            anchors.some((a) => a.href === step.path && a.text === names.get(step.path)),
          `${page.path}: crumb ${JSON.stringify(crumbs[at + 1])} isn't a visible link`
        )
      const last = names.get(page.path) ?? heading
      expect(crumbs.at(-1)?.name === last, `${page.path}: last crumb "${crumbs.at(-1)?.name}", wanted "${last}"`)

      const article = ldOfType(nodes, "Article")

      if (page.path.startsWith("/guides/")) {
        expect(article, `${page.path}: no Article`)
        expect(article!.headline === heading, `${page.path}: headline "${article!.headline}"`)
        expect(stripped(html).includes(`Updated ${article!.dateModified}`), `${page.path}: the date isn't shown`)

        for (const url of (article!.citation as Array<string> | undefined) ?? [])
          expect(links(html, url), `${page.path}: the cited ${url} isn't linked`)
      }

      seen.push(`${page.path} ${facts}`)
    }

    return seen.join(", ")
  })

  await check(
    "every comparison has a matrix, where the other side is cheaper, a verdict and a next step, dated",
    async () => {
      for (const data of COMPARISON_PAGES_DATA) {
        const html = await html200(data.path)
        const text = stripped(html)
        const matrix = /<section id="matrix"[\s\S]*?<\/section>/.exec(html)?.[0] ?? ""
        const rows = matrix.match(/<tr\b/g)?.length ?? 0
        expect(rows === data.rows.length + 1, `${data.path}: ${rows - 1} matrix rows for ${data.rows.length}`)

        for (const column of data.columns)
          expect(stripped(matrix).includes(column), `${data.path}: no ${column} column`)

        for (const id of ["cheaper", "verdict", "next", "who"])
          expect(html.includes(`id="${id}"`), `${data.path}: no #${id} answer`)
        expect(data.checked && text.includes(`Their facts checked ${data.checked}`), `${data.path}: no checked date`)
        expect(data.sources.length > 0, `${data.path}: cites nothing`)
      }

      return COMPARISON_PAGES_DATA.map(
        (data) => `${data.slug}: ${data.rows.length} rows, ${data.sources.length} sources`
      ).join("; ")
    }
  )

  await check(
    "every price on a comparison or article is cited or catalog.json's, and every cited source is listed with its date",
    async () => {
      for (const page of GUIDE_PAGES) {
        const html = await html200(page.path)
        const uncited = uncitedPrices(html)
        expect(uncited.length === 0, `${page.path}: prices neither cited nor ours: ${uncited.join(", ")}`)

        const cited = [
          ...new Set(
            anchorsOf(mainOf(html))
              .map((a) => decodeAmp(a.href))
              .filter((href) => SOURCE_URLS.has(href))
          )
        ]

        const listed = /<section id="sources"[\s\S]*?<\/section>/.exec(html)?.[0] ?? ""

        for (const url of cited) {
          const source = Object.values(SOURCES).find((candidate) => candidate.url === url)!
          expect(
            decodeAmp(listed).includes(`href="${url}"`) && stripped(listed).includes(`Checked ${source.checked}`),
            `${page.path}: ${url} isn't in its sources with its date`
          )
        }
      }

      return `${GUIDE_PAGES.length} pages`
    }
  )

  await check(
    "a test page has a #retest section exactly where a guideline gives an interval, quoted and linked",
    async () => {
      const withRetest: Array<string> = []

      for (const data of TEST_PAGES_DATA) {
        const html = await html200(data.path)
        const section = /<section id="retest"[\s\S]*?<\/section>/.exec(html)?.[0]
        const guidelines = RETEST[data.entry.slug] ?? []
        expect(Boolean(section) === guidelines.length > 0, `${data.path}: #retest is ${Boolean(section)}`)

        for (const { source, quote } of guidelines) {
          expect(stripped(section!).includes(quote), `${data.path}: the quote from ${source} isn't on the page`)
          expect(decodeAmp(section!).includes(`href="${SOURCES[source].url}"`), `${data.path}: ${source} isn't linked`)
        }

        if (section) withRetest.push(data.entry.slug)
      }

      expect(withRetest.length > 0, "no test page has a retest section")

      return `${withRetest.length} pages: ${withRetest.join(", ")}`
    }
  )

  // ── the calculators ──

  // Each calculator's list.ts entry with its page's paths and its tests' pages.
  const TOOL_PAGES_DATA = TOOLS.map((tool) => {
    const path = `/tools/${tool.slug}`

    return {
      ...tool,
      path,
      markdown: `${path}.md`,
      url: `${ORIGIN}${path}`,
      tests: tool.tests.map((slug) => TEST_PAGES_DATA.find((test) => test.entry.slug === slug)!)
    }
  })

  // Step 1 is the setup prompt and step 2 the panel's prompt, both as text in the prerendered HTML; under the answer is
  // the ask for an agent that already has bloodwork.sh, pointing at the page's twin. The twin carries the text, the
  // formula and both prompts, never the form. The index, /tools, is in llms.txt and the footer (not the sitemap),
  // links every calculator and has its twin.
  await check(
    `the ${TOOL_PAGES.length} calculators answer with twins, listed in llms.txt, noindex, both prompts in the HTML`,
    async () => {
      expect(TOOL_PAGES.length === 4, `${TOOL_PAGES.length} calculators`)

      const [llms, full, sitemap] = await Promise.all(
        ["/llms.txt", "/llms-full.txt", "/sitemap.xml"].map(async (path) => (await get(path)).text())
      )

      for (const data of TOOL_PAGES_DATA) {
        const html = await html200(data.path)
        const noindex = /<meta name="robots" content="noindex"\s*\/?>/.test(html)
        expect(noindex, `${data.path}: no robots noindex meta`)
        expect(
          headingOf(html).startsWith(data.name.replace(/ calculator$/, "")),
          `${data.path}: h1 is ${headingOf(html)}`
        )
        expect(llms!.includes(`](${ORIGIN}${data.markdown})`), `llms.txt doesn't list ${data.markdown}`)
        expect(llms!.includes("## Calculators"), "llms.txt has no Calculators section")
        expect(full!.includes(`<!-- source: ${ORIGIN}${data.path} -->`), `llms-full lacks ${data.path}`)
        expect(!sitemap!.includes(`${ORIGIN}${data.path}<`), `the sitemap lists ${data.path}`)

        const steps = /<section id="get-tested"[\s\S]*?<\/section>/.exec(html)?.[0] ?? ""
        expect(stripped(steps).includes(SETUP_PROMPT), `${data.path}: no setup prompt in #get-tested`)
        expect(stripped(steps).includes(data.prompt), `${data.path}: no panel prompt in #get-tested`)

        const ask = /<div id="ask"[\s\S]*?<\/button>/.exec(html)?.[0] ?? ""
        expect(
          stripped(ask).includes(`Help me calculate my ${data.metric} with the logic at ${data.url}.md.`),
          `${data.path}: no ask prompt under the answer`
        )
        expect(
          html.indexOf('id="ask"') < html.indexOf("data-calculator"),
          `${data.path}: the ask isn't beside the calculator`
        )
        expect(steps.indexOf(SETUP_PROMPT) < steps.indexOf(data.prompt), `${data.path}: the panel prompt comes first`)

        for (const test of data.tests)
          expect(rowLinking(html, test.path), `${data.path}: the price table doesn't link ${test.path}`)

        const uncited = uncitedPrices(html)
        expect(uncited.length === 0, `${data.path}: prices neither cited nor ours: ${uncited.join(", ")}`)

        const listed = /<section id="sources"[\s\S]*?<\/section>/.exec(html)?.[0] ?? ""

        const cited = [
          ...new Set(
            anchorsOf(mainOf(html))
              .map((a) => decodeAmp(a.href))
              .filter((href) => SOURCE_URLS.has(href))
          )
        ]

        expect(cited.length > 0, `${data.path}: cites nothing`)

        for (const url of cited) {
          const source = Object.values(SOURCES).find((candidate) => candidate.url === url)!
          expect(
            decodeAmp(listed).includes(`href="${url}"`) && stripped(listed).includes(`Checked ${source.checked}`),
            `${data.path}: ${url} isn't in its sources with its date`
          )
        }

        const nodes = ldNodes(html)
        const app = ldOfType(nodes, "WebApplication")
        expect(
          app?.name === data.name && app.url === data.url,
          `${data.path}: WebApplication is ${JSON.stringify(app)}`
        )
        expect(
          JSON.stringify(crumbsOf(nodes).map((crumb) => crumb.name)) ===
            JSON.stringify(["Home", "Calculators", data.name]),
          `${data.path}: crumbs ${JSON.stringify(crumbsOf(nodes))}`
        )
        await writeFile(`${OUT}/${fileOf(data.path)}.ld.json`, JSON.stringify(nodes, null, 2))

        const twin = await get(data.markdown)
        expect(twin.status === 200, `${data.markdown}: ${twin.status}`)
        const markdown = await twin.text()
        await writeFile(`${OUT}/${fileOf(data.markdown)}`, markdown)
        expect(
          markdown.includes(SETUP_PROMPT) && markdown.includes(data.prompt),
          `${data.markdown}: a prompt is missing`
        )
        expect(markdown.includes("```text"), `${data.markdown}: no formula block`)
        expect(markdown.includes(`${data.url}.md`), `${data.markdown}: no ask prompt pointing at it`)
        expect(!markdown.includes("Fill in every field"), `${data.markdown}: carries the form`)

        const negotiated = await get(data.path, "text/markdown")
        expect(
          negotiated.headers.get("content-type")?.startsWith("text/markdown"),
          `${data.path}: Accept text/markdown gets ${negotiated.headers.get("content-type")}`
        )
      }

      const index = await html200(TOOLS_INDEX.path)
      expect(!sitemap!.includes(`${ORIGIN}${TOOLS_INDEX.path}<`), "the sitemap lists /tools")
      expect(llms!.includes(`](${ORIGIN}${TOOLS_INDEX.markdown})`), "llms.txt doesn't list /tools.md")
      expect(full!.includes(`<!-- source: ${ORIGIN}${TOOLS_INDEX.path} -->`), "llms-full lacks /tools")
      expect((await get(TOOLS_INDEX.markdown)).status === 200, "/tools.md doesn't answer")

      for (const data of TOOL_PAGES_DATA)
        expect(
          anchorsOf(mainOf(index)).some((a) => a.href === data.path),
          `/tools doesn't link ${data.path}`
        )

      expect(!stripped(index).includes("Then ask it"), "/tools still says what to ask")

      for (const data of TOOL_PAGES_DATA) {
        const image = await get(`/tools/${data.slug}.webp`)
        expect(
          image.status === 200 && image.headers.get("content-type") === "image/webp",
          `/tools/${data.slug}.webp: ${image.status} ${image.headers.get("content-type")}`
        )
        expect(index.includes(`src="/tools/${data.slug}.webp"`), `/tools has no header for ${data.slug}`)
      }

      const footer = /<footer\b[\s\S]*?<\/footer>/.exec(index)?.[0] ?? ""
      expect(footer.includes('href="/tools"'), "the footer doesn't link /tools")
      const crumbs = crumbsOf(ldNodes(index)).map((crumb) => crumb.name)
      expect(
        JSON.stringify(crumbs) === JSON.stringify(["Home", "Calculators"]),
        `/tools crumbs ${JSON.stringify(crumbs)}`
      )

      return [
        ...TOOL_PAGES_DATA.map((data) => `${data.slug}: ${data.tests.length} tests`),
        `/tools lists ${TOOL_PAGES_DATA.length}, all in the sitemap`
      ].join("; ")
    }
  )

  // Each function runs as an agent would run it: written out as a module of its own, then imported. The LDL cases sit
  // below 400 mg/dL of triglycerides, between 400 and 800 (no Friedewald) and above 800 (neither).
  await check("each calculator's twin carries a JavaScript function that computes what calc.ts does", async () => {
    const SAMPLE = {
      age: 40,
      albumin: 4.5,
      creatinine: 0.9,
      glucose: 90,
      crp: 1,
      lymphocytePercent: 30,
      mcv: 90,
      rdw: 13,
      alp: 70,
      wbc: 6
    }

    const OLDER = {
      age: 60,
      albumin: 4,
      creatinine: 1.1,
      glucose: 110,
      crp: 4,
      lymphocytePercent: 25,
      mcv: 92,
      rdw: 14.5,
      alp: 90,
      wbc: 7.5
    }

    const runs: Array<string> = []

    for (const data of TOOL_PAGES_DATA) {
      const markdown = await (await get(data.markdown)).text()
      const script = /```js\n([\s\S]*?)\n```/.exec(markdown)?.[1]
      expect(script, `${data.markdown}: no js block`)
      const name = /function (\w+)\(/.exec(script!)?.[1]
      const module = `${OUT}/${fileOf(data.path)}.script.mjs`
      await writeFile(module, `${script}\nexport default ${name}\n`)
      const fn: (...args: Array<unknown>) => unknown = (await import(module)).default

      if (data.slug === "homa-ir-calculator") {
        for (const [args, expected] of [
          [[90, 10], homaIr(90, 10)],
          [[5, 60, "mmol/L", "pmol/L"], homaIr(5 * 18.016, 10)]
        ] as const) {
          const got = Number(fn(...args))
          expect(Math.abs(got - expected) < 1e-9, `${name}(${args.join(", ")}) = ${got}, calc.ts says ${expected}`)
          runs.push(`${name}(${args.join(", ")}) = ${got.toFixed(2)}`)
        }
      } else if (data.slug === "fib-4-calculator") {
        const fibArgs: ReadonlyArray<readonly [number, number, number, number]> = [
          [50, 30, 25, 250],
          [70, 60, 40, 140]
        ]

        for (const args of fibArgs) {
          const got = Number(fn(...args))
          const expected = fib4(...args)
          expect(Math.abs(got - expected) < 1e-9, `${name}(${args.join(", ")}) = ${got}, calc.ts says ${expected}`)
          runs.push(`${name}(${args.join(", ")}) = ${got.toFixed(2)}`)
        }
      } else if (data.slug === "ldl-calculator") {
        const lipidArgs: ReadonlyArray<readonly [number, number, number]> = [
          [200, 50, 150],
          [260, 35, 500],
          [300, 30, 900]
        ]

        for (const args of lipidArgs) {
          const got = JSON.stringify(fn(...args))
          const expected = JSON.stringify(lipids(...args))
          expect(got === expected, `${name}(${args.join(", ")}) = ${got}, calc.ts says ${expected}`)
          runs.push(`${name}(${args.join(", ")}) = ${got}`)
        }
      } else {
        for (const input of [SAMPLE, OLDER]) {
          const got = Number(fn(input))
          const expected = phenoAge(input).years
          expect(Math.abs(got - expected) < 1e-9, `${name}(age ${input.age}) = ${got}, calc.ts says ${expected}`)
          runs.push(`${name}(age ${input.age}) = ${got.toFixed(1)}`)
        }
      }
    }

    return runs.join("; ")
  })

  // PhenoAge is filled in with a 40-year-old's results; the page's years are calc.ts's arithmetic.
  await check(
    "the HOMA-IR and PhenoAge calculators compute in the browser, and all three prompts copy",
    async (shots) => {
      const [homa, pheno] = TOOL_PAGES_DATA

      const { page, errors } = await open(
        plain,
        { ...VIEWPORTS.desktop, permissions: ["clipboard-read", "clipboard-write"] },
        homa!.path
      )

      const result = (tool: string) => page.locator(`[data-result="${tool}"]`).innerText()

      await page.getByLabel("Fasting glucose", { exact: true }).fill("90")
      await page.getByLabel("Fasting insulin", { exact: true }).fill("10")
      const mgDl = await result("homa-ir")
      expect(mgDl === homaIr(90, 10).toFixed(2), `90 mg/dL × 10 µIU/mL shows ${mgDl}`)

      await page.getByLabel("Fasting glucose unit").selectOption("mmol/L")
      await page.getByLabel("Fasting glucose", { exact: true }).fill("5")
      await page.getByLabel("Fasting insulin unit").selectOption("pmol/L")
      await page.getByLabel("Fasting insulin", { exact: true }).fill("60")
      const si = await result("homa-ir")
      expect(si === ((5 * 10) / 22.5).toFixed(2), `5 mmol/L × 60 pmol/L shows ${si}`)
      await shoot(page, "tools-homa-ir-calculator-result.png", shots)

      await page.locator('[data-copy-tool-prompt="ask"]').click()
      await page.waitForTimeout(200)
      const ask = await page.evaluate(() => navigator.clipboard.readText())
      expect(
        ask ===
          `Help me calculate my HOMA-IR with the logic at ${homa!.url}.md. Use my ${homa!.inputs}, or order me a test to collect them.`,
        `the ask copy gave:\n${ask}`
      )

      await page.locator('[data-copy-tool-prompt="panel"]').click()
      await page.waitForTimeout(200)
      const panel = await page.evaluate(() => navigator.clipboard.readText())
      expect(panel === homa!.prompt, `the panel copy gave:\n${panel}`)

      await page.locator("#get-tested [data-copy-prompt]").click()
      await page.waitForTimeout(200)
      const setup = await page.evaluate(() => navigator.clipboard.readText())
      expect(setup === SETUP_PROMPT, `the setup copy gave:\n${setup}`)

      const events = await pirschEvents(page)
      const named = (name: string) => events.filter((event) => event.name === name).map((event) => event.meta)
      expect(
        JSON.stringify(named("calculated")) === JSON.stringify([{ tool: "homa-ir" }]),
        `calculated: ${JSON.stringify(named("calculated"))}`
      )
      const copies = named("prompt_copied").map((meta) => meta.where)
      expect(
        JSON.stringify(copies) === JSON.stringify(["tool_ask", "tool_panel", "tool"]),
        `prompt_copied: ${copies.join(", ")}`
      )
      await page.context().close()

      const input = {
        age: 40,
        albumin: 4.5,
        creatinine: 0.9,
        glucose: 90,
        crp: 1,
        lymphocytePercent: 30,
        mcv: 90,
        rdw: 13,
        alp: 70,
        wbc: 6
      }

      const labels: Record<keyof typeof input, string> = {
        age: "Age",
        albumin: "Albumin",
        creatinine: "Creatinine",
        glucose: "Glucose",
        alp: "Alkaline phosphatase",
        lymphocytePercent: "Lymphocytes",
        mcv: "Mean cell volume (MCV)",
        rdw: "Red cell distribution width (RDW)",
        wbc: "White blood cells (WBC)",
        crp: "hs-CRP"
      }

      const second = await open(plain, VIEWPORTS.desktop, pheno!.path)

      for (const [key, label] of Object.entries(labels)) {
        expect((await second.page.locator(`[data-result="phenoage"]`).innerText()) === "—", `a result before ${label}`)
        await second.page.getByLabel(label, { exact: true }).fill(String(input[key as keyof typeof input]))
      }

      const expected = phenoAge(input).years
      const shown = await second.page.locator(`[data-result="phenoage"]`).innerText()
      expect(shown === `${expected.toFixed(1)} years`, `PhenoAge shows ${shown}, expected ${expected.toFixed(1)}`)
      expect(expected > 30 && expected < 40, `a healthy 40-year-old's PhenoAge is ${expected}`)
      const note = await second.page.getByText(/than your age\.$/).innerText()
      expect(note.includes(`${(input.age - expected).toFixed(1)} years younger`), `the note says ${note}`)
      await shoot(second.page, "tools-phenoage-calculator-result.png", shots)
      await second.page.context().close()

      expect(errors.length === 0 && second.errors.length === 0, [...errors, ...second.errors].join("\n"))

      return `HOMA-IR ${mgDl} and ${si}; PhenoAge ${shown} at age ${input.age}`
    }
  )

  // The same lipid panel in mmol/L reads back in mmol/L; past 400 mg/dL of triglycerides Friedewald isn't valid.
  await check("the FIB-4 and LDL calculators compute in the browser, in both lipid unit systems", async (shots) => {
    const fibPage = TOOL_PAGES_DATA.find((data) => data.slug === "fib-4-calculator")!
    const ldlPage = TOOL_PAGES_DATA.find((data) => data.slug === "ldl-calculator")!
    const { page, errors } = await open(plain, VIEWPORTS.desktop, fibPage.path)

    for (const [label, value] of [
      ["Age", "50"],
      ["AST", "30"],
      ["ALT", "25"],
      ["Platelets", "250"]
    ] as const)
      await page.getByLabel(label, { exact: true }).fill(value)

    const score = await page.locator('[data-result="fib-4"]').innerText()
    expect(score === fib4(50, 30, 25, 250).toFixed(2), `FIB-4 shows ${score}`)
    await shoot(page, "tools-fib-4-calculator-result.png", shots)
    await page.context().close()

    const second = await open(plain, VIEWPORTS.desktop, ldlPage.path)
    const row = (label: string) => second.page.locator(`[data-row="${label}"]`).innerText()
    await second.page.getByLabel("Total cholesterol", { exact: true }).fill("200")
    await second.page.getByLabel("HDL cholesterol", { exact: true }).fill("50")
    await second.page.getByLabel("Triglycerides", { exact: true }).fill("150")
    const expected = lipids(200, 50, 150)
    const ldl = await second.page.locator('[data-result="ldl"]').innerText()
    expect(ldl === `${expected.nih!.toFixed(0)} mg/dL`, `LDL shows ${ldl}`)
    expect((await row("LDL (Friedewald)")) === "120 mg/dL", `Friedewald shows ${await row("LDL (Friedewald)")}`)
    expect((await row("Total cholesterol / HDL")) === "4.00", `TC/HDL shows ${await row("Total cholesterol / HDL")}`)
    expect((await row("Triglycerides / HDL")) === "3.00", `TG/HDL shows ${await row("Triglycerides / HDL")}`)
    await shoot(second.page, "tools-ldl-calculator-result.png", shots)

    await second.page.getByLabel("Units on your report").selectOption("mmol/L")
    await second.page.getByLabel("Total cholesterol", { exact: true }).fill("5.17")
    await second.page.getByLabel("HDL cholesterol", { exact: true }).fill("1.29")
    await second.page.getByLabel("Triglycerides", { exact: true }).fill("5")
    const si = lipids(5.17 * 38.67, 1.29 * 38.67, 5 * 88.57)
    const siLdl = await second.page.locator('[data-result="ldl"]').innerText()
    expect(siLdl === `${(si.nih! / 38.67).toFixed(2)} mmol/L`, `LDL in mmol/L shows ${siLdl}`)
    expect(
      (await row("LDL (Friedewald)")) === "not valid at these triglycerides",
      `Friedewald at 443 mg/dL of triglycerides shows ${await row("LDL (Friedewald)")}`
    )
    await second.page.context().close()

    expect(errors.length === 0 && second.errors.length === 0, [...errors, ...second.errors].join("\n"))

    return `FIB-4 ${score}; LDL ${ldl} (Friedewald 120 mg/dL), ${siLdl}`
  })

  for (const data of TOOL_PAGES_DATA)
    await check(
      `${data.path} renders under the CSP without errors, desktop and phone, no sideways scroll`,
      async (shots) => {
        for (const device of ["desktop", "phone"] as const) {
          const { page: tab, errors } = await open(plain, VIEWPORTS[device], data.path)
          const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
          await shoot(tab, `${fileOf(data.path)}-${device}.png`, shots, true)
          await tab.context().close()
          expect(errors.length === 0, `${device}: ${errors.join("\n")}`)
          expect(overflow <= 0, `${device}: scrolls sideways by ${overflow}px`)
        }

        return undefined
      }
    )

  await check(
    `${TOOL_PAGES[0]!.path}: the first paint waits on no stylesheet, within its budget, and nothing shifts`,
    () => firstPaintWithin(TOOL_PAGES[0]!.path, 40_000)
  )

  // Each source gets a plain fetch first; a site that turns scripts away (a 403 or a challenge) is tried again in a real
  // browser.
  await check("every source is cited on a page and resolves", async () => {
    const pages = await Promise.all(
      [...GUIDE_PAGES.map((page) => page.path), ...TOOL_PAGES.map((page) => page.path), ...ENTRIES.map(pathOf)].map(
        html200
      )
    )

    const hrefs = new Set(pages.flatMap((html) => anchorsOf(html).map((a) => decodeAmp(a.href))))
    const unused = Object.entries(SOURCES).filter(([, source]) => !hrefs.has(source.url))
    expect(unused.length === 0, `never cited: ${unused.map(([id]) => id).join(", ")}`)

    const UA =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

    const statusOf = async (url: string) => {
      try {
        const response = await fetch(url, {
          headers: { "User-Agent": UA, Accept: BROWSER_ACCEPT, "Accept-Language": "en-US,en;q=0.9" },
          signal: AbortSignal.timeout(30_000)
        })

        if (response.status < 400) return { fetch: response.status, browser: undefined }

        const context = await plain.newContext({ userAgent: UA })

        try {
          const page = await context.newPage()
          const answer = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 })

          return { fetch: response.status, browser: answer?.status() ?? 0 }
        } finally {
          await context.close()
        }
      } catch (error) {
        return { fetch: 0, browser: 0, error: String(error) }
      }
    }

    const checked = await Promise.all(
      Object.entries(SOURCES).map(async ([id, source]) => ({ id, url: source.url, ...(await statusOf(source.url)) }))
    )

    await writeFile(`${OUT}/sources.json`, JSON.stringify(checked, null, 2))
    const ok = (status: number | undefined) => status !== undefined && status >= 200 && status < 400
    const broken = checked.filter((entry) => !ok(entry.fetch) && !ok(entry.browser))
    expect(
      broken.length === 0,
      broken.map((entry) => `${entry.id} ${entry.url}: ${entry.fetch}/${entry.browser}`).join("\n")
    )

    return `${checked.length} sources, ${checked.filter((entry) => entry.browser !== undefined).length} through a browser`
  })

  const comparison = COMPARISON_PAGES[0]!
  const article = ARTICLE_PAGES.find((page) => page.path.endsWith("/full-blood-panel-cost"))!

  for (const path of [comparison.path, article.path, compareIndex.path])
    await check(`${path}: the first paint waits on no stylesheet, within its budget, and nothing shifts`, () =>
      firstPaintWithin(path, 40_000)
    )

  for (const path of [comparison.path, article.path])
    await check(
      `${path} renders under the CSP without errors, desktop and phone, no sideways scroll`,
      async (shots) => {
        for (const device of ["desktop", "phone"] as const) {
          const { page: tab, errors } = await open(plain, VIEWPORTS[device], path)
          const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
          await shoot(tab, `${fileOf(path)}-${device}.png`, shots, true)
          await tab.context().close()
          expect(errors.length === 0, `${device}: ${errors.join("\n")}`)
          expect(overflow <= 0, `${device}: scrolls sideways by ${overflow}px`)
        }

        return undefined
      }
    )
} finally {
  await plain.close()
  await webgpu.close()

  if (preview.pid) process.kill(-preview.pid, "SIGTERM")
}

// ── summary ───────────────────────────────────────────────────────────────────

const failed = results.filter((r) => !r.ok).length

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, "<br>")

const summary = [
  `# bloodwork.sh site ${failed ? "FAILED" : "passed"}: ${results.length - failed}/${results.length}`,
  "",
  `every check against the built Worker in workerd through \`vite preview\` (${PREVIEW})`,
  "",
  ...notes.map((note) => `- ${note}`),
  "",
  "| | check | detail | screenshots |",
  "| --- | --- | --- | --- |",
  ...results.map(
    (r) =>
      `| ${r.ok ? "✓" : "✗"} | ${cell(r.name)} | ${cell(r.detail)} | ${r.shots.map((f) => `[${f}](${f})`).join(" ")} |`
  ),
  ""
].join("\n")

await writeFile(`${OUT}/summary.md`, summary)

console.log(`\n${summary}\nartifacts: ${OUT}`)

process.exit(failed ? 1 : 0)
