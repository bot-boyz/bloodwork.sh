import { type FigureDef, HL, type Pt, type Stage } from "./hairline/kernel.js"

/**
 * Draw: four capped collection tubes standing in a rack, each filled to its own level. The tube nearest the pointer
 * fills up, its neighbours less the farther they are, each on its own spring; the nearest one's level takes the
 * bright stroke. At rest the levels are uneven, as a draw leaves them. The slider is the reach, in viewBox units:
 * how far along the rack the filling spreads.
 */
const { Cam, circ, clamp, facing, fit, mk, open, pointer, poly, prism, proj, put, register, rings, ringAt, run } = HL

const { disposer, solid, spring, stepS } = HL

const RW = 106,
  RD = 28,
  RH = 14,
  TR = 6.2,
  LR = 4.9,
  TH = 50,
  KR = 7.2,
  KH = 11,
  MAX = TH - 6

const XS = [17, 41, 65, 89],
  Y = RD / 2,
  REST = [14, 30, 9, 22],
  LIT = 1

const BAND = [RH + 14, RH + 34]

// The rack, a rounded block with a hole round each tube's foot; the tubes, each with a label (two seams round the front)
// and a cap with one rib, their blood a column inside the glass whose top is the level. The pointer's distance along
// the row to each tube's resting centre on screen sets its level.
function mount({ stage, svg, read }: Stage, value: number) {
  const bag = disposer()
  let reach = value
  const C = Cam(45, 0.5, 2.3)
  fit(
    C,
    [
      [0, 0, 0],
      [RW, RD, 0],
      [RW, 0, 0],
      [0, RD, 0],
      [XS[0]!, Y, RH + TH + KH],
      [XS[3]!, Y, RH + TH + KH]
    ],
    200,
    166
  )
  const P = proj(C)
  const front = facing(C)
  const at = (r: number, x: number) => circ(r, 40).map((q) => ({ ...q, u: q.u + x, v: q.v + Y }))

  const g = mk("g", {}, svg)
  const [rr, ri] = rings(0, 0, RW, RD, 6, 1.6)
  put(solid(g), prism(P, front, rr, ri, 0, RH))

  const tubes = XS.map((x, i) => {
    mk("path", { d: poly(ringAt(P, at(TR + 1.4, x), RH)), class: "nf lo" }, g)
    put(solid(g), prism(P, front, at(TR, x), null, RH, RH + TH))
    const fill = mk("path", { class: i === LIT ? "nf hi" : "nf" }, g)
    const seam = (z: number) => open(ringAt(P, run(at(TR, x), front), z))
    mk("path", { d: seam(BAND[0]!) + seam(BAND[1]!), class: "nf lo" }, g)
    const [kr, ki] = [at(KR, x), at(KR - 1.3, x)]
    put(solid(g), prism(P, front, kr, ki, RH + TH, RH + TH + KH))
    mk("path", { d: open(ringAt(P, run(kr, front), RH + TH + KH * 0.45)), class: "nf lo" }, g)

    return { x, inner: at(LR, x), fill, sp: spring(REST[i]!), drawn: Number.NaN }
  })

  function drawTube(t: (typeof tubes)[number]) {
    if (t.sp.x === t.drawn) return
    t.drawn = t.sp.x
    t.fill.setAttribute("d", prism(P, front, t.inner, null, RH, RH + Math.max(1, t.sp.x)).sil)
  }

  const B = register(stage, (dt) => {
    let moving = false

    for (const t of tubes) {
      if (stepS(t.sp, dt)) moving = true
      drawTube(t)
    }

    return moving
  })

  bag.add(B.unregister)

  const cx = XS.map((x) => P(x, Y, RH)[0])
  let lit = LIT

  function aim(p: Pt | null) {
    let near = -1
    tubes.forEach((t, i) => {
      if (!p) {
        t.sp.t = REST[i]!

        return
      }

      const u = Math.abs(p[0] - cx[i]!) / reach
      t.sp.t = clamp(MAX * (1 - u), 6, MAX)

      if (near < 0 || Math.abs(p[0] - cx[i]!) < Math.abs(p[0] - cx[near]!)) near = i
    })
    const inside = p !== null && p[0] > cx[0]! - 30 && p[0] < cx[3]! + 30
    const next = inside ? near : LIT

    if (!inside && p) {
      tubes.forEach((t, i) => {
        t.sp.t = REST[i]!
      })
    }

    if (next !== lit) {
      tubes[lit]!.fill.classList.remove("hi")
      tubes[next]!.fill.classList.add("hi")
      lit = next
    }

    read.textContent = inside ? `tube ${near + 1}` : "rest"
    B.wake()
  }

  bag.add(pointer(stage, { move: aim, leave: () => aim(null) }))
  bag.add(() => svg.replaceChildren())

  return {
    set: (v: number) => {
      reach = v
    },
    destroy: bag.dispose
  }
}

export const draw: FigureDef = {
  name: "draw",
  means: "Four collection tubes in a rack: the one nearest the pointer fills, its neighbours less the farther away.",
  rules: [1, 3, 5, 9],
  range: [40, 70, 110],
  tour: [[150, 150], [250, 150], [200, 160], null],
  mount
}
