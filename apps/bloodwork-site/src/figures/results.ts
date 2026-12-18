import { type FigureDef, HL, type Pt, type Stage } from "./hairline/kernel.js"

/**
 * Results: a lab report lying on the lab's PDF, one row per marker: a rule for its name, a tab for its value, a dot
 * for its flag. The row under the pointer lifts off the sheet, and its neighbours after it, less and later the
 * farther they are. At rest the bright mark is the one flagged row's dot; a picked row's tab takes it. The slider
 * is the stagger, in ms.
 */
const { Cam, clamp, facing, fit, flatDot, mk, place, pointer, prism, proj, put, register, rings, seg, unproj } = HL

const { disposer, solid, tdone, tset, tval, tween } = HL

const W = 92,
  L = 108,
  ST = 1.4,
  Y0 = 36,
  G = 16,
  TX = 40,
  TT = 2.4,
  LIFT = 22

const ROWS = [
  { name: "ApoB", len: 30, flag: "dot m" },
  { name: "Lp(a)", len: 38, flag: "dot" },
  { name: "HbA1c", len: 18, flag: "dot off" },
  { name: "ferritin", len: 26, flag: "dot off" },
  { name: "TSH", len: 14, flag: "dot off" }
]

const NAMES = [24, 20, 26, 22, 16]

const FLAGGED = 1

// The PDF under the report, peeking out below and to the side, then the report: its header and a rule under it, and
// its rows. `pick(a)` lifts row a (-1 lays them all down), the lift and its delay falling off with distance. The sheet
// lies flat and never moves, so `hit` puts the pointer on its plane and reads the row from its y.
function mount({ stage, svg, read }: Stage, value: number) {
  const bag = disposer()
  let stag = value
  const C = Cam(45, 0.5, 2.25)
  fit(
    C,
    [
      [0, 0, 0],
      [W + 8, L + 10, 0],
      [W + 8, 0, 0],
      [0, L + 10, 0],
      [TX + 38, Y0, LIFT + TT]
    ],
    200,
    166
  )
  const P = proj(C)
  const front = facing(C)

  const g = mk("g", {}, svg)
  const [pr, pi] = rings(7, 9, W + 7, L + 9, 3, 1)
  put(solid(g), prism(P, front, pr, pi, -ST, 0))
  const [sr, si] = rings(0, 0, W, L, 3, 1)
  put(solid(g), prism(P, front, sr, si, 0, ST))
  mk("path", { d: seg(P(8, 10, ST), P(38, 10, ST)) + seg(P(8, 16, ST), P(26, 16, ST)), class: "nf" }, g)
  mk("path", { d: seg(P(8, 24, ST), P(W - 8, 24, ST)), class: "nf lo" }, g)

  const rows = ROWS.map((r, i) => {
    const y = Y0 + i * G
    mk("path", { d: seg(P(8, y, ST), P(8 + NAMES[i]!, y, ST)), class: "nf lo" }, g)
    const [tr, ti] = rings(TX, y - 3, TX + r.len, y + 3, 2, 0.8)
    const el = solid(g)
    const dot = flatDot(g, C, 1.7, r.flag)

    return { y, tr, ti, el, dot, z: tween(0), drawn: Number.NaN }
  })

  function drawRow(r: (typeof rows)[number], z: number) {
    if (z === r.drawn) return
    r.drawn = z
    put(r.el, prism(P, front, r.tr, r.ti, ST + z, ST + z + TT))
    place(r.dot, P(W - 10, r.y, ST + z))
  }

  const B = register(stage, (_dt, now) => {
    let moving = false

    for (const r of rows) {
      drawRow(r, tval(r.z, now))

      if (!tdone(r.z, now)) moving = true
    }

    return moving
  })

  bag.add(B.unregister)

  let act = -1

  function pick(a: number) {
    if (a === act) return
    const now = performance.now()
    const from = a >= 0 ? a : act
    act = a
    rows.forEach((r, i) => {
      const d = Math.abs(i - from)
      tset(r.z, a < 0 ? 0 : LIFT * [1, 0.38, 0.12][Math.min(d, 2)]!, now, d * stag)
      r.el.sil.classList.toggle("hi", i === a)
    })
    rows[FLAGGED]!.dot.classList.toggle("m", a >= 0 && a !== FLAGGED)
    read.textContent = a < 0 ? "rest" : ROWS[a]!.name
    B.wake()
  }

  function hit(p: Pt) {
    const [x, y] = unproj(C, p[0], p[1], ST)

    if (x < 0 || x > W || y < Y0 - G / 2 || y > Y0 + (ROWS.length - 0.5) * G) return -1

    return clamp(Math.round((y - Y0) / G), 0, ROWS.length - 1)
  }

  bag.add(pointer(stage, { move: (p) => pick(hit(p)), leave: () => pick(-1) }))
  bag.add(() => svg.replaceChildren())

  return {
    set: (v: number) => {
      stag = v
    },
    destroy: bag.dispose
  }
}

export const results: FigureDef = {
  name: "results",
  means: "A lab report on its PDF, one row per marker: the row under the pointer lifts, its neighbours less.",
  rules: [1, 2, 4, 10],
  range: [0, 40, 90],
  tour: [[150, 160], [190, 200], [220, 140], null],
  mount
}
