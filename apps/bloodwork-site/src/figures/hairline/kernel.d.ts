// Types for the vendored Hairline kernel (kernel.js: @lucasmarkes/hairline's src/core as the hairline-create skill
// ships it, unchanged but for the `export { HL }` line appended so Vite can import it). Only what the figures call.

export type Pt = [number, number]

export type Pt3 = [number, number, number]

export type Sample = { u: number; v: number; nu: number; nv: number }

export type Ring = Sample[]

export type Camera = { az: number; k: number; S: number; ox: number; oy: number }

export type Project = (x: number, y: number, z: number) => Pt

export type Spring = { x: number; v: number; t: number; k: number; c: number; m: number; eps: number }

export type Tween = { from: number; to: number; t0: number; dur: number }

export type Solid = { g: SVGGElement; sil: SVGPathElement; cr: SVGPathElement }

export type Board = { wake: () => void; unregister: () => void }

export type Disposer = { add: (fn: () => void) => void; dispose: () => void }

export type Read = { textContent: string | null }

export type Stage = { stage: HTMLElement; svg: SVGSVGElement; read: Read }

export type Handle = { set: (value: number) => void; destroy: () => void }

/** A figure in the shape hairline() takes: `range` is the slider's number at intensity 0, 0.5 and 1. */
export type FigureDef = {
  name: string
  means: string
  rules: number[]
  range: [number, number, number]
  tour: (Pt | null)[] | null
  mount: (stage: Stage, value: number) => Handle
}

export declare const HL: {
  Cam: (azDeg: number, k: number, S: number) => Camera
  fit: (C: Camera, points: Pt3[], cx: number, cy: number) => void
  proj: (C: Camera) => Project
  unproj: (C: Camera, sx: number, sy: number, z: number) => Pt
  facing: (C: Camera) => (sample: Sample) => boolean
  rrect: (u0: number, v0: number, u1: number, v1: number, r: number, n?: number) => Ring
  circ: (R: number, n?: number) => Ring
  rings: (x0: number, y0: number, x1: number, y1: number, r: number, b: number) => [Ring, Ring]
  prism: (
    P: Project,
    front: (s: Sample) => boolean,
    ring: Ring,
    inner: Ring | null,
    z0: number,
    z1: number
  ) => {
    sil: string
    crease: string
  }
  ringAt: (P: Project, ring: Ring, z: number) => Pt[]
  run: (ring: Ring, keep: (s: Sample) => boolean) => Ring
  hull: (points: Pt[]) => Pt[]
  fillet: (points: Pt[], radii: number[], n?: number) => Pt[]
  poly: (points: Pt[]) => string
  open: (points: Pt[]) => string
  seg: (a: Pt, b: Pt) => string
  clamp: (v: number, a: number, b: number) => number
  lerp: (a: number, b: number, t: number) => number
  rad: (deg: number) => number
  spring: (x: number, opts?: Partial<Pick<Spring, "k" | "c" | "m" | "eps">>) => Spring
  stepS: (sp: Spring, dt: number) => boolean
  tween: (v: number, dur?: number) => Tween
  tset: (tw: Tween, to: number, now: number, delay: number) => void
  tval: (tw: Tween, now: number) => number
  tdone: (tw: Tween, now: number) => boolean
  mk: <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number> | null,
    parent?: Element
  ) => SVGElementTagNameMap[K]
  solid: (parent: Element) => Solid
  put: (solid: Solid, paths: { sil: string; crease: string }) => void
  flatDot: (parent: Element, C: Camera, r: number, cls: string) => SVGEllipseElement
  place: (el: Element, point: Pt) => void
  register: (stage: HTMLElement, tick: (dt: number, now: number) => boolean) => Board
  pointer: (
    stage: HTMLElement,
    handlers: { move: (p: Pt) => void; down?: (p: Pt) => void; leave: () => void }
  ) => () => void
  disposer: () => Disposer
  inject: (root: Document) => void
  tour: (stage: HTMLElement, stops: (Pt | null)[], onStop?: (i: number) => void) => { stop: () => void }
  LAP: (Pt | null)[]
}
