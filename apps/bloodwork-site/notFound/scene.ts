// The 404 page's scene (NotFound.tsx starts it once the page has hydrated): a cracked specimen tube hangs on a thread
// over a pool of ASCII blood and drips into it, faster while it swings.
//
// A click or tap in the dark pricks it (a spatter of drops forms there and falls). A click on the tube knocks it: it
// swings away from the click and spills a few drops, and the third knock shatters it, its glass falling and its blood
// spilling into the pool, which then rests higher. Dragging in the dark keeps drawing blood along the path, and moving
// across the pool ripples it (the pool is a 1D wave settling back to its resting level). Cells are drawn from the rack's
// ramp " .:;+*#%@" from oxblood to arterial, brightest at the surface and under the pointer, darker with depth. Under
// reduced motion it draws one still frame (a drop swelling at the tip, one halfway down, a rippled pool) and takes no
// input.

const RAMP = " .:;+*#%@"

// oxblood → clot → arterial, the rack's colours.
const STOPS = [
  [55, 4, 8],
  [118, 7, 20],
  [255, 69, 73]
] as const

const SHADES = Array.from({ length: 17 }, (_, index) => {
  const t = (index / 16) * 2
  const [from, to] = t < 1 ? [STOPS[0], STOPS[1]] : [STOPS[1], STOPS[2]]
  const k = t < 1 ? t : t - 1
  const [r, g, b] = from.map((value, channel) => Math.round(value + (to[channel]! - value) * k))

  return `rgb(${r},${g},${b})`
})

const ASH = "#998f90"

const VEIN = "#2d2424"

const ARTERIAL = "#ff4549"

// The tube: interior width W, a three-row cap, `glass` rows, two taper rows and the broken tip (dripping from TIP). It
// hangs from a pivot (the thread's end, the cap's top centre). Blood fills columns 1..W of the glass rows and the first
// taper row, 2..W-1 of the second. `glass` is as many rows (3 to 13) as fit beside the thread, cap, taper, room to fall
// and the pool.
const W = 8

const TIP = 5

const POOL_BASE = 2.6

const POOL_MAX = 5

const GRAVITY = 1700

const MAX_DROPS = 260

const MAX_SPRAY = 140

/** Knocks it takes to shatter the tube. */
const BREAK_AT = 3

/** How many drops one prick spatters, and how far (in cells) they spread. */
const SPATTER = 7

const SPATTER_RADIUS = 1.6

/** Seconds a new drop swells where it formed before it falls. */
const FORM_SECONDS = 0.2

/** A drag in the dark drips a few drops every DRAG_STEP px it travels. */
const DRAG_STEP = 10

/** The longest simulated step, in seconds, so a long gap (a background tab) resumes rather than replays. */
const MAX_STEP = 0.05

/** A falling drop; `spill` drops (the shattered tube's blood) land as volume rather than as a splash. */
type Drop = { x: number; y: number; vx: number; vy: number; age: number; form: number; spill?: boolean }

/** A piece of the shattered tube: one of its glyphs, flying, then lying on the pool. */
type Shard = { x: number; y: number; vx: number; vy: number; glyph: string; resting: boolean }

type Spray = { x: number; y: number; vx: number; vy: number; life: number; glyph: string }

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

// A cheap per-cell flicker in [-1, 1], stable for a sixth of a second.
const flicker = (column: number, row: number, tick: number) => {
  const n = Math.sin(column * 127.1 + row * 311.7 + tick * 74.7) * 43758.5453

  return (n - Math.floor(n)) * 2 - 1
}

const shade = (lum: number) => SHADES[Math.round(clamp(lum, 0, 1) * 16)]!

const glyph = (lum: number) => RAMP[clamp(Math.round(lum * 8), 1, 8)]!

/** A knock's push on the tube's swing: from the left it swings right (a negative angle). */
const knockSpin = (fromLeft: boolean) => (fromLeft ? -1 : 1) * (2.4 + Math.random())

/** Starts the scene in the page's `[data-scene]` box, once (a second call, as React's StrictMode makes, does nothing). */
export const mountScene = async () => {
  const box = document.querySelector<HTMLElement>("[data-scene]")
  const canvas = box?.querySelector("canvas")
  const context = canvas?.getContext("2d")

  if (!box || !canvas || !context || box.dataset.mounted) return
  box.dataset.mounted = ""

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches
  const hint = document.querySelector<HTMLElement>("[data-hint]")

  if (hint && !still) {
    if (matchMedia("(pointer: coarse)").matches) hint.textContent = hint.textContent?.replace("Click", "Tap") ?? ""
    hint.hidden = false
  }

  let px = 14
  let cw = 8
  let ch = 17
  let width = 0
  let height = 0
  let columns = 0
  let rows = 0
  let glass = 8

  let pivotX = 0
  let pivotY = 0
  let angle = 0
  let spin = 0

  let pool = new Float32Array(0)
  let poolSpeed = new Float32Array(0)
  const drops: Array<Drop> = []
  const spray: Array<Spray> = []
  const pointer = { x: -1e4, y: -1e4 }
  let lancet = { x: 0, y: 0, life: 0 }
  let nextDrip = 0.6
  let time = 0
  let pricks = 0
  let knocks = 0
  let broken = false
  let poolBase = POOL_BASE
  const shards: Array<Shard> = []

  const tubeLines = (): Array<string> => {
    const lines = [`.${"-".repeat(W)}.`, `[${"|".repeat(W)}]`, `'${"=".repeat(W)}'`]

    for (let row = 0; row < glass; row++) lines.push(row === 2 ? `|${" ".repeat(W)}\\` : `|${" ".repeat(W)}|`)
    lines.push(`\\${" ".repeat(W)}/`, ` \\${" ".repeat(W - 2)}/ `, "  `-. .-'  ")

    return lines
  }

  const interior = (row: number): [number, number] | null => {
    if (row < 3) return null

    if (row < 3 + glass + 1) return [1, W]

    if (row === 3 + glass + 1) return [2, W - 1]

    return null
  }

  const tip = (): [number, number] => {
    const local = { x: (TIP - (W + 2) / 2 + 0.5) * cw, y: (3 + glass + 2.6) * ch }
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    return [pivotX + local.x * cos - local.y * sin, pivotY + local.x * sin + local.y * cos]
  }

  const poolTop = (x: number) => {
    const column = clamp(Math.floor(x / cw), 0, columns - 1)

    return height - (pool[column] ?? poolBase) * ch
  }

  const layout = () => {
    const rect = box.getBoundingClientRect()
    const dpr = Math.min(devicePixelRatio || 1, 2)

    width = rect.width
    height = rect.height
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    context.setTransform(dpr, 0, 0, dpr, 0, 0)

    px = width < 480 ? 12 : 14
    context.font = `${px}px "IBM Plex Mono", ui-monospace, monospace`
    cw = context.measureText("M").width
    ch = Math.round(px * 1.25)
    columns = Math.ceil(width / cw)
    rows = Math.floor(height / ch)

    glass = clamp(rows - 2 - 3 - 3 - 5 - Math.ceil(POOL_BASE) - 1, 3, 13)
    pivotX = Math.round(width / 2)
    pivotY = Math.max(ch * 1.5, (height - (glass + 6 + 5 + POOL_BASE) * ch) / 2)

    const previous = pool
    pool = new Float32Array(columns).fill(poolBase)
    poolSpeed = new Float32Array(columns)

    for (let column = 0; column < Math.min(previous.length, columns); column++) pool[column] = previous[column]!
  }

  const splash = (x: number, strength: number) => {
    const column = clamp(Math.floor(x / cw), 0, columns - 1)

    for (let offset = -2; offset <= 2; offset++) {
      const at = column + offset

      if (at < 0 || at >= columns) continue
      poolSpeed[at]! -= strength * (offset === 0 ? 1 : 0.5)
      pool[at] = Math.min(POOL_MAX, pool[at]! + 0.05 * (3 - Math.abs(offset)))
    }

    const top = poolTop(x)
    const count = Math.round(2 + strength / 3)

    for (let index = 0; index < count && spray.length < MAX_SPRAY; index++)
      spray.push({
        x,
        y: top,
        vx: (Math.random() - 0.5) * 260,
        vy: -(140 + Math.random() * 220) * Math.min(1.4, strength / 6),
        life: 0.35 + Math.random() * 0.35,
        glyph: "',`."[index % 4]!
      })
  }

  const drip = (x: number, y: number, form = 0, vx = 0, vy = 0, spill = false) => {
    if (drops.length < MAX_DROPS) drops.push({ x, y, vx, vy, age: 0, form, spill })
  }

  const pourIntoPool = (x: number) => {
    const column = clamp(Math.floor(x / cw), 0, columns - 1)

    for (let offset = -1; offset <= 1; offset++) {
      const at = column + offset

      if (at < 0 || at >= columns) continue
      pool[at] = Math.min(POOL_MAX, pool[at]! + (offset === 0 ? 0.12 : 0.06))
      poolSpeed[at]! -= 0.6
    }
  }

  const tubeCellOnScreen = (row: number, column: number): [number, number] => {
    const local = { x: (column - (W + 2) / 2 + 0.5) * cw, y: (row + 0.5) * ch }
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    return [pivotX + local.x * cos - local.y * sin, pivotY + local.x * sin + local.y * cos]
  }

  const shatter = () => {
    broken = true
    box.dataset.broken = "true"
    const lines = tubeLines()
    const level = 3 + glass * 0.38

    for (let row = 0; row < lines.length; row++) {
      const line = lines[row]!
      const span = interior(row)

      for (let column = 0; column < line.length; column++) {
        const [x, y] = tubeCellOnScreen(row, column)

        if (span && column >= span[0] && column <= span[1]) {
          if (row >= level) drip(x, y, 1, (Math.random() - 0.5) * 120 + spin * 40, -Math.random() * 120, true)
          continue
        }

        if (line[column] === " ") continue
        shards.push({
          x,
          y,
          vx: (column - (W + 1) / 2) * 30 + (Math.random() - 0.5) * 160 + spin * 50,
          vy: -80 - Math.random() * 260,
          glyph: line[column]!,
          resting: false
        })
      }
    }

    poolBase = POOL_BASE + 1.4
    spin = 0
    angle = 0
  }

  const step = (dt: number) => {
    time += dt

    spin += (-14 * angle - 2.2 * spin) * dt
    angle += spin * dt
    nextDrip -= dt * (1 + Math.min(3, Math.abs(spin) * 2))

    if (!broken && nextDrip <= 0) {
      const [x, y] = tip()
      drip(x, y)
      nextDrip = 1.3 + Math.random() * 1.1
    }

    for (let index = drops.length - 1; index >= 0; index--) {
      const drop = drops[index]!
      drop.age += dt

      if (drop.form < 1) {
        drop.form = Math.min(1, drop.form + dt / FORM_SECONDS)
        continue
      }

      drop.vy += GRAVITY * dt
      drop.x = clamp(drop.x + drop.vx * dt, 0, width - 1)
      drop.y += drop.vy * dt

      if (drop.y >= poolTop(drop.x)) {
        if (drop.spill) pourIntoPool(drop.x)
        else splash(drop.x, clamp(drop.vy / 160, 2, 7))
        drops.splice(index, 1)
      }
    }

    for (let index = spray.length - 1; index >= 0; index--) {
      const bead = spray[index]!
      bead.life -= dt
      bead.vy += GRAVITY * dt
      bead.x += bead.vx * dt
      bead.y += bead.vy * dt

      if (bead.life <= 0 || (bead.vy > 0 && bead.y > poolTop(bead.x))) spray.splice(index, 1)
    }

    for (const shard of shards) {
      if (shard.resting) continue
      shard.vy += GRAVITY * dt
      shard.x = clamp(shard.x + shard.vx * dt, cw / 2, width - cw / 2)
      shard.y += shard.vy * dt
      const floor = poolTop(shard.x) - ch * 0.35

      if (shard.y >= floor) {
        shard.y = floor
        shard.resting = true
      }
    }

    for (const shard of shards) if (shard.resting) shard.y = poolTop(shard.x) - ch * 0.35

    const damping = 0.35 ** dt

    for (let column = 0; column < columns; column++) {
      const left = pool[column - 1] ?? pool[column]!
      const right = pool[column + 1] ?? pool[column]!
      poolSpeed[column] = clamp((poolSpeed[column]! + (left + right - 2 * pool[column]!) * 380 * dt) * damping, -12, 12)
    }

    for (let column = 0; column < columns; column++)
      pool[column] = clamp(
        pool[column]! + poolSpeed[column]! * dt + (poolBase - pool[column]!) * 2.5 * dt,
        0.4,
        POOL_MAX
      )

    lancet.life = Math.max(0, lancet.life - dt)
  }

  const lum = (x: number, y: number, depth: number, column: number, row: number) => {
    const base = 0.32 + 0.68 * Math.exp(-depth / 2.2) + flicker(column, row, Math.floor(time * 6)) * 0.08
    const near = Math.hypot(x - pointer.x, y - pointer.y) / (cw * 5)

    return base + (near < 1 ? (1 - near) * 0.35 : 0)
  }

  const drawFloorAndGrid = () => {
    context.fillStyle = VEIN
    context.globalAlpha = 0.45

    for (let y = height - ch * 6; y > 0; y -= ch * 6) context.fillRect(0, Math.round(y), width, 1)
    context.globalAlpha = 1
    context.fillRect(0, height - 1, width, 1)
  }

  const drawThread = () => {
    context.fillStyle = ASH
    context.globalAlpha = 0.5

    for (let y = 0; y < pivotY - ch * 0.2; y += ch) context.fillText(":", pivotX - cw / 2, y)
    context.globalAlpha = 1
  }

  const drawTubeOrShards = () => {
    context.fillStyle = ASH

    for (const shard of shards) context.fillText(shard.glyph, shard.x - cw / 2, shard.y - ch / 2)

    const lines = broken ? [] : tubeLines()
    const level = 3 + glass * 0.38
    const tilt = Math.tan(-angle) * (cw / ch)

    context.save()
    context.translate(pivotX, pivotY)
    context.rotate(angle)
    context.translate(-((W + 2) / 2) * cw, 0)

    for (let row = 0; row < lines.length; row++) {
      const line = lines[row]!
      const span = interior(row)

      for (let column = 0; column < line.length; column++) {
        const char = line[column]!
        const y = row * ch

        if (span && column >= span[0] && column <= span[1]) {
          const surface = level + tilt * (column - (W + 1) / 2) + Math.sin(time * 3 + column * 0.7) * spin * 0.25
          const depth = row - surface

          if (depth < -0.5) continue

          const light = lum(pivotX + (column - (W + 2) / 2) * cw, pivotY + y, Math.max(0, depth), column, row)
          context.fillStyle = shade(light)
          context.fillText(depth < 0 ? "." : glyph(light), column * cw, y)
          continue
        }

        if (char === " ") continue
        context.fillStyle = ASH
        context.fillText(char, column * cw, y)
      }
    }

    context.restore()
  }

  const drawPool = () => {
    for (let column = 0; column < columns; column++) {
      const surface = pool[column]!
      const x = column * cw

      for (let row = 0; row < Math.ceil(surface); row++) {
        const cover = surface - row
        const y = height - (row + 1) * ch
        const depth = surface - row - 1

        if (cover < 1) {
          context.fillStyle = shade(0.55 + cover * 0.4)
          context.fillText(RAMP[clamp(Math.round(cover * 3), 1, 3)]!, x, y)
          continue
        }

        const light = lum(x, y, depth, column, row)
        context.fillStyle = shade(light)
        context.fillText(glyph(light), x, y)
      }
    }
  }

  const drawDropsAndSpray = () => {
    for (const drop of drops) {
      context.fillStyle = ARTERIAL

      if (drop.form < 1) {
        context.fillText(drop.form < 0.5 ? "." : "o", drop.x - cw / 2, drop.y - ch / 2)
        continue
      }

      context.fillText("o", drop.x - cw / 2, drop.y - ch / 2)
      context.fillStyle = shade(0.6)

      if (drop.vy > 250) context.fillText(":", drop.x - cw / 2, drop.y - ch * 1.4)

      if (drop.vy > 600) context.fillText("'", drop.x - cw / 2, drop.y - ch * 2.3)
    }

    for (const bead of spray) {
      context.fillStyle = shade(0.5 + bead.life)
      context.fillText(bead.glyph, bead.x - cw / 2, bead.y - ch / 2)
    }

    if (lancet.life > 0) {
      context.globalAlpha = lancet.life / 0.3
      context.fillStyle = ASH
      context.fillText("+", lancet.x - cw / 2, lancet.y - ch / 2)
      context.globalAlpha = 1
    }
  }

  const draw = () => {
    context.clearRect(0, 0, width, height)
    context.textBaseline = "top"
    drawFloorAndGrid()
    drawThread()
    drawTubeOrShards()
    drawPool()
    drawDropsAndSpray()
  }

  await document.fonts.load(`14px "IBM Plex Mono"`).catch(() => undefined)
  layout()
  box.dataset.ready = ""

  if (still) {
    for (let column = 0; column < columns; column++) pool[column] = POOL_BASE + Math.sin(column * 0.35) * 0.35
    const [x, y] = tip()
    drip(x, y, 0.6)
    drops.push({ x, y: (y + poolTop(x)) / 2, vx: 0, vy: 500, age: 0, form: 1 })
    draw()
    box.dataset.state = "still"
    new ResizeObserver(() => {
      layout()
      draw()
    }).observe(box)

    return
  }

  box.dataset.state = "running"

  let visible = true
  let last = performance.now()
  let frame = 0

  const loop = (now: number) => {
    step(Math.min(MAX_STEP, (now - last) / 1000))
    last = now
    draw()
    frame = visible ? requestAnimationFrame(loop) : 0
  }

  new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true

    if (visible && !frame) {
      last = performance.now()
      frame = requestAnimationFrame(loop)
    }
  }).observe(box)

  new ResizeObserver(layout).observe(box)

  const local = (event: PointerEvent) => {
    const rect = box.getBoundingClientRect()

    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const onTube = (x: number, y: number) =>
    Math.abs(x - pivotX) < ((W + 4) / 2) * cw && y > pivotY - ch && y < pivotY + (glass + 7) * ch

  let dragging = false
  let lastDrop = { x: 0, y: 0 }

  let bled = 0

  const bleed = (x: number, y: number) => {
    if (y >= poolTop(x)) return
    bled++
    box.dataset.bled = String(bled)

    for (let index = 0; index < 3; index++)
      drip(x + (Math.random() - 0.5) * cw * 1.6, y + (Math.random() - 0.5) * ch * 0.8, Math.random() * 0.5)
  }

  const spatter = (x: number, y: number) => {
    lancet = { x, y, life: 0.3 }

    for (let index = 0; index < SPATTER; index++) {
      const reach = index === 0 ? 0 : Math.sqrt(Math.random()) * SPATTER_RADIUS
      const turn = Math.random() * Math.PI * 2
      drip(x + Math.cos(turn) * reach * cw, y + Math.sin(turn) * reach * ch * 0.6, Math.random() * 0.6)
    }
  }

  box.addEventListener("pointerdown", (event) => {
    const { x, y } = local(event)
    dragging = !onTube(x, y) || broken
    lastDrop = { x, y }
    box.setPointerCapture(event.pointerId)

    if (!broken && onTube(x, y)) {
      spin += knockSpin(x < pivotX)
      knocks++
      box.dataset.knocks = String(knocks)

      if (knocks >= BREAK_AT) {
        shatter()

        return
      }

      for (let index = 0; index < 3; index++) {
        const [tipX, tipY] = tip()
        drip(tipX + (index - 1) * cw * 0.6, tipY + index * ch * 0.4, 0.5)
      }

      return
    }

    pricks++
    box.dataset.pricks = String(pricks)

    if (y >= poolTop(x)) {
      splash(x, 5)

      return
    }

    spatter(x, y)
  })

  box.addEventListener("pointermove", (event) => {
    const { x, y } = local(event)
    const column = Math.floor(x / cw)

    if (dragging && Math.hypot(x - lastDrop.x, y - lastDrop.y) >= DRAG_STEP) {
      bleed(x, y)
      lastDrop = { x, y }
    }

    if (column >= 0 && column < columns && y > poolTop(x) - ch * 1.5)
      poolSpeed[column]! -= clamp(Math.abs(event.movementX) * 0.6, 0, 6)

    pointer.x = x
    pointer.y = y
  })

  const stopDrag = () => {
    dragging = false
  }

  box.addEventListener("pointerup", stopDrag)
  box.addEventListener("pointercancel", stopDrag)

  box.addEventListener("pointerleave", () => {
    pointer.x = -1e4
    pointer.y = -1e4
  })
}
