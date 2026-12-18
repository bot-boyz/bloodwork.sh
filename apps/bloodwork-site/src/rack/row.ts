// A row of vessels as a small simulation, independent of React and of the renderer, shared by the desktop rack and the
// phone's vial row. The row is a conveyor belt: the reel's marker sits in the focus slot (the leftmost, or the second
// where the fit says so), and each step of the reel moves the belt one vessel left (right when the reel goes back): the
// end vessel drains, then rides off the box's edge as the next one rides in empty at the other end, fills, and its cap
// drops on from above; shaking knocks, sloshes and spills into a pool that drains before the vessels refill, and the
// pointer leans and sloshes the blood. React owns the vessel elements; this moves them (transforms, opacity, data
// attributes) and fills the GPU scene each frame.

import { type MarkerId, markerIndex } from "../content"
import type { Renderer } from "./gpu"
import {
  CAP_ROWS,
  clamp01,
  flick,
  FOOT_ROWS,
  hash,
  interiorRows,
  levelFor,
  markerAt,
  MAX_DROPS,
  MAX_VESSELS,
  POOL_COLUMNS,
  RAMP,
  ringStep,
  VESSEL_BASE,
  writeVessel
} from "./layout"

type VialState = "arriving" | "idle" | "leaving" | "spilled" | "refilling"

export type VialEntry = { readonly key: string; readonly marker: MarkerId }

// How the row fits its box: how many vessels, the slot the reel's marker sits in, the font size (a cell is 0.6 of it
// wide and 1.2 tall), the vessels' body rows and the gap above them, in CSS px.
export type RowFit = {
  readonly count: number
  readonly focus: number
  readonly fontSize: number
  readonly body: number
  readonly padTop: number
}

export type VialElements = {
  readonly root: HTMLElement
  readonly rotor: HTMLElement
  readonly cap: HTMLElement
  readonly glass: HTMLElement
  readonly blood: HTMLElement
}

type Vial = {
  key: string
  marker: MarkerId
  // Its belt position (the leftmost slot holds position `pos`) and where a belt slide started it from.
  at: number
  x0: number
  slot: number
  state: VialState
  since: number
  x: number
  vx: number
  rattle: number
  rattleV: number
  // Its lean (radians, + leans right) and how fast it's changing: the belt's acceleration rocks it, a spring rights it.
  sway: number
  swayV: number
  level: number
  from: number
  opacity: number
  cap: number
  gone: boolean
}

// A belt step runs in three phases that never overlap, about 750 ms in all: the end vessel drains (DRAIN_MS), the
// belt slides one slot (SLIDE_MS), carrying it off the box's edge and the new one in, empty, from the other, and the
// new one fills (FILL_MS) and its cap falls on (CAP_MS). Only then does the reel's marker light up and fill.
const DRAIN_MS = 220

const SLIDE_MS = 260

// Other moves (the width changing) follow a critically damped spring of this rate, rad/s.
const SPRING_W = 22

const FILL_MS = 180

const CAP_MS = 320

// The cap falls from CAP_FALL lines above under gravity for the first CAP_LAND of its time, then hops CAP_HOP lines.
const CAP_FALL = 5

const CAP_LAND = 0.8

const CAP_HOP = 0.25

// How far above its seat the cap is, in lines, at `progress` (0 → 1) of its drop.
const capLift = (progress: number) =>
  progress < CAP_LAND
    ? CAP_FALL * (1 - (progress / CAP_LAND) ** 2)
    : CAP_HOP * Math.sin((Math.PI * (progress - CAP_LAND)) / (1 - CAP_LAND))

const FADE_MS = 200

const SPILL_ACCEL = 15

const KNOCK_ACCEL = 2

// The spring that rights a shaken vial (its rattle and its lean): stiffness (1/s²) and damping (1/s). Soft and under-
// damped (about 4 Hz, a damping ratio near 0.12), so a vial bounces a few times as it settles.
const SETTLE_K = 600

const SETTLE_C = 6

// How far the belt's acceleration (px/s²) leans a vial (radians per px/s² at rest), and the most it leans: carried
// left, its top lags to the right, and when the belt stops it swings past upright and back.
const SWAY_GAIN = 0.004 / 600

const MAX_SWAY = 0.25

// A pointer's push to the one vial under it at full strength, in px/s of its spring (which rings out in about a
// third of a second: `rattle` in tick).
const POKE = 160

const STILL_MS = 1000

const GRAVITY = 900

const MAX_TILT = (35 * Math.PI) / 180

// A mouse over the vials: its position leans the blood a little (LEAN, radians at the box's edge), and only fast
// movement sloshes it. Above HOVER_DEAD px/s a sweep kicks the blood near it and shakes the vial under it (POKE),
// rising steeply to full strength at HOVER_FULL and beyond, and leans up to LEAN + LEAN_FLICK while the flick lasts.
const LEAN = 0.06

const LEAN_FLICK = 0.18

const KICK = 40

const HOVER_DEAD = 1000

const HOVER_FULL = 2400

// A drag across the phone's row: a slow one leans the blood a quarter of the way, a fast one (DRAG_DEAD to DRAG_FULL
// px/s) all the way to MAX_TILT; only above KNOCK_DEAD px/s does it knock the vials, at full strength by KNOCK_FULL.
const DRAG_SLOW = 0.25

const DRAG_DEAD = 500

const DRAG_FULL = 1400

const KNOCK_DEAD = 1000

const KNOCK_FULL = 3000

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

export class RowEngine {
  private vials: Vial[] = []
  private readonly elements = new Map<string, VialElements>()
  private selected: MarkerId
  private width = 0
  private height = 0
  private readonly fit: (width: number, height: number) => RowFit
  private readonly vesselWidth: number
  private body = 3
  private padTop = 0
  private cell = 6
  private line = 12
  private count = 0
  private focus = 0
  // The belt position the leftmost slot shows, the one the reel wants there, and the way the belt last moved.
  private pos = 0
  private target = 0
  // Where the belt is in a step, when its slide ends, and which way the step that's exiting goes (0: a resize).
  private phase: "idle" | "exit" | "slide" | "enter" = "idle"
  private slideUntil = 0
  private stepDir = 0
  // The marker shown as selected (full and bright): the reel's, once the belt has finished moving to it.
  private lit: MarkerId
  private generation = 0
  private renderer: Renderer | undefined
  private readonly drops = new Float32Array(MAX_DROPS * 5)
  private dropCursor = 0
  private readonly impulse = new Float32Array(MAX_VESSELS)
  private readonly pool = new Float32Array(POOL_COLUMNS)
  private lastShake = Number.NEGATIVE_INFINITY
  private spilling = false
  private spills = 0
  private tilt = 0
  private tiltTarget = 0
  private dragX: number | undefined
  private dragTime = 0
  // The pointer over the desktop rack: where it is, how lit the blood under it is, the slosh it's giving (decaying)
  // and how far a recent flick has raised the lean.
  private readonly pointer = { x: 0, y: 0, inside: false, at: 0, glow: 0, kick: 0, flick: 0 }
  private lastAttr = 0
  private lastTime = 0
  private readonly root: HTMLElement
  private readonly onList: (list: readonly VialEntry[], lit: MarkerId) => void
  readonly reduced: boolean

  constructor(options: {
    root: HTMLElement
    entries: readonly VialEntry[]
    selected: MarkerId
    vesselWidth: number
    fit: (width: number, height: number) => RowFit
    reduced: boolean
    onList: (list: readonly VialEntry[], lit: MarkerId) => void
  }) {
    this.root = options.root
    this.selected = options.selected
    this.lit = options.selected
    this.vesselWidth = options.vesselWidth
    this.fit = options.fit
    this.reduced = options.reduced
    this.onList = options.onList
    this.vials = options.entries.map((e, i) => this.makeVial(e, i, "idle", 0))

    for (const v of this.vials) v.level = levelFor(v.marker, this.lit)
  }

  attach(key: string, els: VialElements | undefined): void {
    if (!els) {
      this.elements.delete(key)

      return
    }

    this.elements.set(key, els)
    const vial = this.vials.find((v) => v.key === key)

    if (vial) els.root.dataset.state = vial.state
  }

  setRenderer(renderer: Renderer | undefined): void {
    this.renderer = renderer
  }

  // The reel moved: the belt will step the short way round to the new marker.
  setSelected(marker: MarkerId): void {
    this.target += ringStep(markerAt(this.target + this.focus), marker)
    this.selected = marker
  }

  // The first measurement places the belt as it should be; later ones change it a vessel at a time. A new focus slot
  // moves the belt under it, so the reel's marker stays in it.
  resize(width: number, height: number): void {
    const first = this.width === 0
    const fit = this.fit(width, height)
    this.width = width
    this.height = height
    this.count = fit.count
    this.body = fit.body
    this.padTop = fit.padTop
    this.cell = fit.fontSize * 0.6
    this.line = fit.fontSize * 1.2
    const shift = fit.focus - this.focus
    this.focus = fit.focus

    if (!first) {
      this.pos -= shift
      this.target -= shift

      return
    }

    this.lit = this.selected
    this.pos = markerIndex(this.selected) - this.focus
    this.target = this.pos
    const unused = [...this.vials]

    this.vials = Array.from({ length: this.count }, (_, i) => {
      const at = this.pos + i
      const marker = markerAt(at)
      const reuse = unused.findIndex((v) => v.marker === marker)

      const vial =
        (reuse >= 0 ? unused.splice(reuse, 1)[0] : undefined) ??
        this.makeVial({ key: this.nextKey(marker), marker }, i, "idle", 0)

      vial.at = at
      vial.slot = i
      vial.level = levelFor(marker, this.lit)

      return vial
    })
    this.vials.forEach((v) => {
      v.x = this.targetX(v)
    })
    this.publish()
  }

  handleMotion(event: DeviceMotionEvent, now: number): void {
    if (this.reduced) return
    const g = event.accelerationIncludingGravity

    if (g && g.x !== null && g.y !== null) {
      const angle = (screen.orientation?.angle ?? 0) * (Math.PI / 180)
      const roll = Math.atan2(-g.x, g.y) - angle
      this.tiltTarget = Math.max(-MAX_TILT, Math.min(MAX_TILT, roll))
    }

    const a = event.acceleration

    if (!a || a.x === null) return
    const magnitude = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0)

    if (magnitude > 2.5) this.lastShake = now

    if (magnitude > SPILL_ACCEL) this.spill(Math.sign(a.x ?? 1) || 1, now)
    else if (magnitude > KNOCK_ACCEL) this.knock(Math.min(1, magnitude / (SPILL_ACCEL * 0.6)), Math.sign(a.x ?? 1) || 1)
  }

  // A horizontal drag across the row leans the blood the way it moves (a little when slow, fully when fast) and, when
  // fast, shakes the vial under it (x is the viewport's, as the pointer event gives it).
  drag(x: number | undefined, now: number): void {
    if (this.reduced) return

    if (x === undefined || this.dragX === undefined) {
      this.dragX = x
      this.dragTime = now

      if (x === undefined) this.tiltTarget = 0

      return
    }

    const dt = Math.max(1, now - this.dragTime) / 1000
    const velocity = (x - this.dragX) / dt
    const speed = Math.abs(velocity)
    this.dragX = x
    this.dragTime = now
    const lean = Math.min(1, Math.max(DRAG_SLOW * Math.min(1, speed / DRAG_FULL), flick(speed, DRAG_DEAD, DRAG_FULL)))
    this.tiltTarget = -Math.sign(velocity) * MAX_TILT * lean

    if (speed > KNOCK_DEAD)
      this.poke(x - this.root.getBoundingClientRect().left, flick(speed, KNOCK_DEAD, KNOCK_FULL), Math.sign(velocity))
  }

  // The pointer over the desktop rack (x, y in the box's CSS px), or undefined when it leaves.
  hover(x: number | undefined, y: number, now: number): void {
    const p = this.pointer

    if (x === undefined) {
      p.inside = false

      return
    }

    if (p.inside && !this.reduced) {
      const velocity = (x - p.x) / (Math.max(8, now - p.at) / 1000)
      const strength = flick(velocity, HOVER_DEAD, HOVER_FULL)
      p.kick = Math.sign(velocity) * KICK * strength
      p.flick = Math.max(p.flick, strength)

      if (strength > 0) this.poke(x, strength, Math.sign(velocity))
    }

    p.x = x
    p.y = y
    p.at = now
    p.inside = true
  }

  // One frame. While the belt slides, inertia leans each vessel: the belt pulling it left leans its top right, and
  // braking swings it the other way. An arriving vessel stays empty while the belt carries it in (the slide's end
  // restarts its clock); a leaving one drains, and the belt's slide carries it off and removes it.
  tick(now: number, dt: number): void {
    this.lastTime = now
    this.step(now)
    this.lean(dt)
    this.tilt += (this.tiltTarget - this.tilt) * (1 - Math.exp(-dt * 8))

    const still = now - this.lastShake > STILL_MS

    for (const v of this.vials) {
      const t = now - v.since
      const target = levelFor(v.marker, this.lit)
      const tx = this.targetX(v)

      if (this.reduced) v.x = tx
      else if (this.phase === "slide") {
        const x = v.x0 + (tx - v.x0) * easeInOutCubic(clamp01(1 - (this.slideUntil - now) / SLIDE_MS))
        const vx = dt > 0 ? (x - v.x) / dt : 0
        const accel = dt > 0 ? (vx - v.vx) / dt : 0
        v.x = x
        v.vx = vx
        v.swayV -= accel * SWAY_GAIN * SETTLE_K * dt
      } else {
        const w = SPRING_W
        v.vx += (w * w * (tx - v.x) - 2 * w * v.vx) * dt
        v.x += v.vx * dt
      }

      if (this.pointer.kick !== 0) {
        const near = 1 - Math.abs((v.x + this.vesselPx() / 2 - this.pointer.x) / this.width) * 3
        this.impulse[v.slot] = (this.impulse[v.slot] ?? 0) + this.pointer.kick * Math.max(0, near)
      }

      v.rattleV += (-SETTLE_K * v.rattle - SETTLE_C * v.rattleV) * dt
      v.rattle = Math.max(-6, Math.min(6, v.rattle + v.rattleV * dt))

      if (this.reduced) v.sway = v.swayV = 0
      else {
        v.swayV += (-SETTLE_K * v.sway - SETTLE_C * v.swayV) * dt
        v.sway = Math.max(-MAX_SWAY, Math.min(MAX_SWAY, v.sway + v.swayV * dt))
      }

      if (this.reduced) {
        if (v.state === "arriving") {
          v.opacity = clamp01(t / FADE_MS)
          v.level = target
          v.cap = 1

          if (t >= FADE_MS) this.setState(v, "idle", now)
        } else if (v.state === "leaving") {
          v.opacity = 1 - clamp01(t / FADE_MS)

          if (t >= FADE_MS) v.gone = true
        } else {
          v.level = target
        }

        continue
      }

      switch (v.state) {
        case "arriving": {
          if (this.phase === "slide") break
          v.level = target * easeOutCubic(clamp01(t / FILL_MS))
          v.cap = clamp01((t - FILL_MS) / CAP_MS)

          if (t >= FILL_MS + CAP_MS) this.setState(v, "idle", now)
          break
        }

        case "idle":
          v.level += (target - v.level) * (1 - Math.exp(-dt * 6))
          v.cap = 1
          break
        case "leaving":
          v.level = v.from * (1 - easeOutCubic(clamp01(t / DRAIN_MS)))
          break

        case "spilled":
          v.cap = Math.max(0, v.cap - dt * 12)
          v.level += (v.from - v.level) * (1 - Math.exp(-dt * 14))

          if (still && this.poolDepth() < 0.6) {
            v.from = v.level
            this.setState(v, "refilling", now)
          }

          break
        case "refilling": {
          const fill = clamp01(t / FILL_MS)
          v.level = v.from + (target - v.from) * easeOutCubic(fill)
          v.cap = clamp01((t - FILL_MS) / CAP_MS)

          if (t >= FILL_MS + CAP_MS) this.setState(v, "idle", now)
          break
        }
      }
    }

    if (this.vials.some((v) => v.gone)) {
      this.vials = this.vials.filter((v) => !v.gone)
      this.publish()
    }

    this.stepDrops(dt, still)

    if (this.spilling && this.vials.every((v) => v.state !== "spilled" && v.state !== "refilling")) {
      this.spilling = false
      this.root.dataset.spill = "false"
    }

    this.writeDom(now)
    this.render(now, dt)
  }

  // The pointer's glow and slosh fade; over the rack it leans the blood toward its side (more just after a flick), and
  // otherwise the lean settles once nothing is dragging or shaking the row.
  private lean(dt: number): void {
    const p = this.pointer
    p.glow += ((p.inside ? 1 : 0) - p.glow) * (1 - Math.exp(-dt * 5))
    p.kick *= Math.exp(-dt * 12)
    p.flick *= Math.exp(-dt * 3)

    if (p.inside && !this.reduced) this.tiltTarget = -((p.x / this.width - 0.5) * 2) * (LEAN + LEAN_FLICK * p.flick)
    else if (this.dragX === undefined && this.lastTime - this.lastShake > 300) this.tiltTarget *= Math.exp(-dt * 2)
  }

  // ---- membership ----

  private present(): Vial[] {
    return this.vials.filter((v) => v.state !== "leaving")
  }

  // The belt positions the row shows now, and which present vessels stand outside them and which are missing.
  private gaps(): { outside: Vial[]; missing: number[] } {
    const lo = this.pos
    const present = this.present()
    const outside = present.filter((v) => v.at < lo || v.at >= lo + this.count)

    const missing = Array.from({ length: this.count }, (_, i) => lo + i).filter(
      (at) => !present.some((v) => v.at === at)
    )

    return { outside, missing }
  }

  // The belt's phases. Idle: if the row isn't what its positions call for (the width changed), the vessels off it
  // exit and the missing ones enter after a slide; otherwise, if the reel has moved on, the end vessel on the side the
  // belt moves away from exits. Exit → once it has drained, the belt moves one position, carrying it off the edge and
  // the new vessel in empty at the other end → the new vessel fills → idle, and once the belt has reached the reel's
  // marker, that vessel lights up. A jump runs whole steps back to back, skipping ahead to a row's length away when
  // it's longer than the row, since every vessel would be replaced anyway. Under reduced motion it goes straight to the
  // reel's marker and each slot whose marker changes fades from the old vessel to the new one in place.
  private step(now: number): void {
    if (this.width === 0) return

    if (this.reduced) {
      this.stepReduced(now)

      return
    }

    switch (this.phase) {
      case "exit":
        if (this.vials.some((v) => v.state === "leaving" && now - v.since < DRAIN_MS)) return
        this.startSlide(now)

        return
      case "slide": {
        if (now < this.slideUntil) return

        for (const v of this.vials) {
          v.x = this.targetX(v)

          if (v.state === "leaving") v.gone = true
          else if (v.state === "arriving") this.setState(v, "arriving", now)
        }

        this.phase = "enter"

        return
      }

      case "enter":
        if (this.vials.some((v) => v.state === "arriving")) return
        this.phase = "idle"

        if (this.pos === this.target && this.lit !== this.selected) {
          this.lit = this.selected
          this.publish()
        }

        return
      case "idle":
        break
    }

    const { outside, missing } = this.gaps()

    if (outside.length > 0) {
      for (const v of outside) this.leave(v, now)
      this.phase = "exit"

      return
    }

    if (missing.length > 0) {
      this.startSlide(now)

      return
    }

    if (this.pos === this.target) return
    const dir = Math.sign(this.target - this.pos)

    if (Math.abs(this.target - this.pos) > this.count) {
      const skip = this.target - dir * this.count - this.pos

      for (const v of this.vials) v.at += skip
      this.pos += skip
    }

    const endAt = dir > 0 ? this.pos : this.pos + this.count - 1
    const end = this.vials.find((v) => v.at === endAt)
    this.stepDir = dir
    this.phase = "exit"

    if (end) this.leave(end, now)
  }

  // The belt moves one position (none for a resize): the vessels slide, the drained ones off the box's edge, and
  // the missing ones ride in from where the belt was, empty.
  private startSlide(now: number): void {
    const from = this.pos
    this.pos += this.stepDir
    this.stepDir = 0
    this.phase = "slide"
    this.slideUntil = now + SLIDE_MS

    for (const v of this.vials) v.x0 = v.x

    for (const at of this.gaps().missing) {
      if (this.vials.length >= MAX_VESSELS) break
      const vial = this.arrive(at, now)
      vial.x0 = this.slotX(at - from)
      vial.x = vial.x0
    }

    this.publish()
  }

  private leave(v: Vial, now: number): void {
    v.from = v.level
    this.setState(v, "leaving", now)
  }

  private stepReduced(now: number): void {
    const shift = this.target - this.pos
    this.pos = this.target

    for (const v of this.vials) v.at += shift

    for (const v of this.present()) {
      if (v.marker === markerAt(v.at)) continue
      this.setState(v, "leaving", now)
      this.arrive(v.at, now)
    }

    const { outside, missing } = this.gaps()

    for (const v of outside) this.setState(v, "leaving", now)

    for (const at of missing) this.arrive(at, now)

    if (shift !== 0 || outside.length > 0 || missing.length > 0 || this.lit !== this.selected) {
      this.lit = this.selected
      this.publish()
    }
  }

  private arrive(at: number, now: number): Vial {
    const marker = markerAt(at)
    const vial = this.makeVial({ key: this.nextKey(marker), marker }, this.freeSlot(this.vials), "arriving", now)
    vial.at = at
    vial.level = 0
    vial.cap = 0
    vial.opacity = this.reduced ? 0 : 1
    vial.x = this.slotX(at - this.pos)
    this.vials.push(vial)

    return vial
  }

  // A vessel's resting x: the row split into `count` equal slots, its belt position counted from the left slot.
  private targetX(v: Vial): number {
    return this.slotX(v.at - this.pos)
  }

  private slotX(slot: number): number {
    const width = this.width / Math.max(1, this.count)

    return slot * width + (width - this.vesselPx()) / 2
  }

  private vesselPx(): number {
    return this.vesselWidth * this.cell
  }

  private vesselHeight(): number {
    return (CAP_ROWS + this.body + FOOT_ROWS) * this.line
  }

  private makeVial(entry: VialEntry, slot: number, state: VialState, now: number): Vial {
    return {
      key: entry.key,
      marker: entry.marker,
      at: 0,
      x0: 0,
      slot,
      state,
      since: now,
      x: 0,
      vx: 0,
      rattle: 0,
      rattleV: 0,
      sway: 0,
      swayV: 0,
      level: 0,
      from: 0,
      opacity: 1,
      cap: 1,
      gone: false
    }
  }

  private nextKey(marker: MarkerId): string {
    this.generation += 1

    return `${marker}-${this.generation}`
  }

  private freeSlot(vials: readonly Vial[]): number {
    for (let s = 0; s < MAX_VESSELS; s++) if (!vials.some((v) => v.slot === s)) return s

    return MAX_VESSELS - 1
  }

  private setState(v: Vial, state: VialState, now: number): void {
    v.state = state
    v.since = now
    const el = this.elements.get(v.key)

    if (el) el.root.dataset.state = state
  }

  // Sorts the vessels left to right, places any that just arrived, and hands React the list.
  private publish(): void {
    this.vials.sort((a, b) => a.at - b.at)

    this.root.dataset.lit = this.lit
    this.onList(
      this.vials.map((v) => ({ key: v.key, marker: v.marker })),
      this.lit
    )
  }

  // ---- shaking ----

  // The phone moved: every vial shakes, each by its own amount (a fixed share for its slot, then some chance per jolt).
  private knock(strength: number, direction: number): void {
    for (const v of this.vials) {
      if (v.state === "leaving") continue
      const share = (0.4 + 0.9 * hash(v.slot, 1)) * (0.8 + 0.4 * hash(v.slot, this.lastTime))
      v.rattleV += direction * 200 * share * strength
      this.impulse[v.slot] = (this.impulse[v.slot] ?? 0) + direction * 30 * strength
    }
  }

  // A pointer swept across the row: only the vial under it (x in the box's CSS px) shakes, and springs back.
  private poke(x: number, strength: number, direction: number): void {
    const half = this.width / Math.max(1, this.count) / 2
    const v = this.vials.find((vial) => vial.state !== "leaving" && Math.abs(vial.x + this.vesselPx() / 2 - x) <= half)

    if (!v) return
    v.rattleV += direction * POKE * strength
    this.impulse[v.slot] = (this.impulse[v.slot] ?? 0) + direction * 30 * strength
  }

  private spill(direction: number, now: number): void {
    this.spills += 1
    let spilled = false

    for (const v of this.vials) {
      if (v.state === "arriving" || v.state === "leaving") continue
      const keep = v.state === "spilled" ? 0.85 : 0.3 + 0.25 * hash(v.slot, this.spills)
      const next = Math.max(0.08, v.level * keep)

      if (next >= v.level - 0.01) continue

      if (v.state !== "spilled") this.setState(v, "spilled", now)
      v.from = next
      v.rattleV += direction * 140
      this.impulse[v.slot] = (this.impulse[v.slot] ?? 0) + direction * 60
      this.throwDrops(v, direction, 7)
      spilled = true
    }

    if (spilled && !this.spilling) {
      this.spilling = true
      this.root.dataset.spill = "true"
    }
  }

  // ---- drops and pool ----

  // The vessel's mouth, where spilled drops leave it.
  private mouth(v: Vial): { x: number; y: number } {
    return { x: v.x + v.rattle + this.vesselPx() / 2, y: this.padTop + this.line }
  }

  private throwDrops(v: Vial, direction: number, n: number): void {
    const m = this.mouth(v)

    for (let i = 0; i < n; i++) {
      const k = (this.dropCursor % MAX_DROPS) * 5
      this.dropCursor += 1
      const r1 = hash(this.dropCursor, v.slot)
      const r2 = hash(v.slot, this.dropCursor)
      this.drops[k] = m.x + (r1 - 0.5) * this.cell * 3
      this.drops[k + 1] = m.y
      this.drops[k + 2] = direction * (50 + 170 * r1)
      this.drops[k + 3] = -(90 + 220 * r2)
      this.drops[k + 4] = 1
    }
  }

  private poolDepth(): number {
    let max = 0

    for (let i = 0; i < POOL_COLUMNS; i++) max = Math.max(max, this.pool[i] ?? 0)

    return max
  }

  // Spilled drops fall into the pool. The pool spreads a little; once the phone has been still for a second it drains
  // away.
  private stepDrops(dt: number, still: boolean): void {
    const floor = this.height - 2
    const columns = Math.min(POOL_COLUMNS, Math.ceil(this.width / this.cell))

    for (let i = 0; i < MAX_DROPS; i++) {
      const k = i * 5
      const life = this.drops[k + 4] ?? 0

      if (life <= 0) continue
      this.drops[k + 3] = (this.drops[k + 3] ?? 0) + GRAVITY * dt
      this.drops[k] = (this.drops[k] ?? 0) + (this.drops[k + 2] ?? 0) * dt
      this.drops[k + 1] = (this.drops[k + 1] ?? 0) + (this.drops[k + 3] ?? 0) * dt

      const col = Math.floor((this.drops[k] ?? 0) / this.cell)
      const surface = floor - (this.pool[col] ?? 0) * this.line

      if ((this.drops[k + 1] ?? 0) >= surface || col < 0 || col >= columns) {
        this.drops[k + 4] = 0

        if (col >= 0 && col < columns) {
          this.pool[col] = Math.min(2.5, (this.pool[col] ?? 0) + 0.45)

          if (col > 0) this.pool[col - 1] = Math.min(2.5, (this.pool[col - 1] ?? 0) + 0.2)

          if (col + 1 < columns) this.pool[col + 1] = Math.min(2.5, (this.pool[col + 1] ?? 0) + 0.2)
        }
      }
    }

    for (let i = 1; i < columns - 1; i++) {
      const p = this.pool[i] ?? 0
      const avg = ((this.pool[i - 1] ?? 0) + (this.pool[i + 1] ?? 0)) / 2
      this.pool[i] = p + (avg - p) * Math.min(1, dt * 3)
    }

    if (still)
      for (let i = 0; i < columns; i++) this.pool[i] = Math.max(0, (this.pool[i] ?? 0) * Math.exp(-dt * 12) - dt)
  }

  // ---- output ----

  // Each vessel's root holds its place on the belt; its rotor carries its shake (a nudge sideways and a lean).
  private writeDom(now: number): void {
    const attrs = now - this.lastAttr >= 100

    if (attrs) this.lastAttr = now
    const rows = interiorRows({ width: this.vesselWidth, body: this.body })

    for (const v of this.vials) {
      const el = this.elements.get(v.key)

      if (!el) continue
      el.root.style.transform = `translate3d(${v.x.toFixed(2)}px, 0, 0)`
      el.root.style.opacity = v.opacity.toFixed(3)
      el.rotor.style.transform = `translateX(${v.rattle.toFixed(2)}px) rotate(${(v.rattle * 0.012 + v.sway).toFixed(4)}rad)`
      el.cap.style.transform = `translateY(${(-capLift(v.cap) * this.line).toFixed(2)}px)`
      el.cap.style.opacity = Math.min(1, v.cap * 5).toFixed(3)
      const hidden = Math.round((1 - v.level) * rows) / rows
      el.blood.style.clipPath = `inset(${(hidden * 100).toFixed(1)}% 0 0 0)`

      if (attrs) {
        el.root.dataset.level = (Math.round(v.level * 100) / 100).toString()
        el.root.dataset.slot = (v.at - this.pos).toString()

        if (el.root.dataset.state !== v.state) el.root.dataset.state = v.state
      }
    }
  }

  private render(now: number, dt: number): void {
    const r = this.renderer

    if (!r) return
    const scene = r.scene
    const rows = interiorRows({ width: this.vesselWidth, body: this.body })
    const cols = this.vesselWidth - 2
    const height = this.vesselHeight()
    const tiltRows = -Math.tan(this.tilt) * cols * (this.cell / this.line)
    scene.fill(0, VESSEL_BASE * 4)
    scene[8] = this.pointer.x
    scene[9] = this.pointer.y
    scene[10] = this.pointer.glow
    scene[11] = this.height - 2

    for (const v of this.vials) {
      const left = v.x + v.rattle
      const top = this.padTop
      writeVessel(scene, v.slot, {
        x: left + this.cell,
        y: top + (CAP_ROWS + this.body + 1) * this.line,
        rot: v.rattle * 0.012 + v.sway,
        level: v.level,
        cols,
        rows,
        pivotX: left + this.vesselPx() / 2,
        pivotY: top + height * 0.5,
        selected: v.marker === this.lit,
        opacity: v.opacity,
        tilt: v.state === "leaving" ? 0 : tiltRows,
        impulse: this.impulse[v.slot] ?? 0
      })
      this.impulse[v.slot] = 0
    }

    let drops = 0

    for (let i = 0; i < MAX_DROPS; i++) {
      const k = i * 5
      const life = this.drops[k + 4] ?? 0

      if (life <= 0) continue
      const o = drops * 4
      r.drops[o] = this.drops[k] ?? 0
      r.drops[o + 1] = this.drops[k + 1] ?? 0
      r.drops[o + 2] = life
      r.drops[o + 3] = 5 + ((i * 7) % (RAMP.length - 5))
      drops += 1
    }

    const columns = Math.min(POOL_COLUMNS, Math.ceil(this.width / this.cell))
    r.pool.set(this.pool)
    r.render({
      vessels: MAX_VESSELS,
      drops,
      poolColumns: columns,
      time: now / 1000,
      dt,
      cellWidth: this.cell,
      cellHeight: this.line,
      fontSize: this.cell / 0.6
    })
  }
}
