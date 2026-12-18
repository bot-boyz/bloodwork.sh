import { type FigureDef, HL, type Pt, type Stage } from "./hairline/kernel.js"

/**
 * Pay: a counter tray holding three ways to pay: a tall stack of coins, a short one, and a card leaning in a slot.
 * The pointer picks one: a stack lifts and its coins part, top coin first and the rest after it; the card stands
 * up and rises. The one picked takes the bright stroke from the tall stack's top coin. The slider is the lift, in
 * world units.
 */
const { Cam, circ, clamp, facing, fillet, fit, mk, pointer, poly, prism, proj, put, rad, register, rings, seg } = HL

const { disposer, solid, tdone, tset, tval, tween } = HL

const TW = 124,
  TD = 52,
  TT = 4,
  CR = 11,
  CT = 2.8,
  CY = 26,
  SPREAD = 2.4,
  STEP = 45

const STACKS = [
  { x: 24, n: 7, jit: [0, 0.8, -0.4, 0.6, -0.7, 0.3, 0.9] },
  { x: 58, n: 3, jit: [0, -0.9, 0.5] }
]

const KX0 = 82,
  KX1 = 114,
  KH = 40,
  REST = -16

const CARD: Pt[] = fillet(
  [
    [KX0, 0],
    [KX1, 0],
    [KX1, KH],
    [KX0, KH]
  ],
  [2, 2, 2, 2]
)

const NAMES = ["mpp", "x402", "card"]

// The tray with the card's slot cut across it, the coin stacks, and the card: its back for its thickness, its face with
// a chip and the number's four groups. A single row: the item lit is the one whose resting centre on screen is nearest
// the pointer's x.
function mount({ stage, svg, read }: Stage, value: number) {
  const bag = disposer()
  let lift = value
  const C = Cam(45, 0.5, 2.35)
  fit(
    C,
    [
      [0, 0, 0],
      [TW, TD, 0],
      [TW, 0, 0],
      [0, TD, 0],
      [24, CY, TT + 7 * (CT + SPREAD) + 20],
      [KX1, CY, KH + 20]
    ],
    200,
    166
  )
  const P = proj(C)
  const front = facing(C)

  const g = mk("g", {}, svg)
  const [tr, ti] = rings(0, 0, TW, TD, 8, 2)
  put(solid(g), prism(P, front, tr, ti, 0, TT))
  mk(
    "path",
    {
      d: poly([P(KX0 - 2, CY - 1.5, TT), P(KX1 + 2, CY - 1.5, TT), P(KX1 + 2, CY + 1.5, TT), P(KX0 - 2, CY + 1.5, TT)]),
      class: "nf lo"
    },
    g
  )

  const coins = STACKS.map((st) =>
    st.jit.map((j, k) => {
      const at = (r: number) => circ(r, 36).map((q) => ({ ...q, u: q.u + st.x + j, v: q.v + CY - j * 0.6 }))

      return { ring: at(CR), inner: at(CR - 1.2), el: solid(g), z: tween(TT + k * CT), k }
    })
  )

  const top = coins[0]![coins[0]!.length - 1]!
  top.el.sil.classList.add("hi")

  const back = mk("path", { class: "lo" }, g)
  const face = mk("path", { class: "sil" }, g)
  const chip = mk("path", { class: "nf" }, g)
  const digits = mk("path", { class: "nf lo" }, g)
  const lean = tween(REST)
  const rise = tween(0)

  function drawCard(th: number, z: number) {
    const s = Math.sin(rad(th))
    const c = Math.cos(rad(th))
    const w = (u: number, v: number, t = 0): Pt => P(u, CY + v * s + t * c, TT + z + v * c - t * s)
    back.setAttribute("d", poly(CARD.map(([u, v]) => w(u, v, -1.2))))
    face.setAttribute("d", poly(CARD.map(([u, v]) => w(u, v))))
    chip.setAttribute(
      "d",
      poly(fillet([w(KX0 + 4, KH - 12), w(KX0 + 11, KH - 12), w(KX0 + 11, KH - 20), w(KX0 + 4, KH - 20)], [1, 1, 1, 1]))
    )
    digits.setAttribute(
      "d",
      [0, 1, 2, 3].map((i) => seg(w(KX0 + 4 + i * 6.5, KH - 28), w(KX0 + 8.5 + i * 6.5, KH - 28))).join("")
    )
  }

  const B = register(stage, (_dt, now) => {
    let moving = false

    for (const stack of coins) {
      for (const cn of stack) {
        const z = tval(cn.z, now)
        put(cn.el, prism(P, front, cn.ring, cn.inner, z, z + CT))

        if (!tdone(cn.z, now)) moving = true
      }
    }

    drawCard(tval(lean, now), tval(rise, now))

    return moving || !tdone(lean, now) || !tdone(rise, now)
  })

  bag.add(B.unregister)

  const centres = [P(STACKS[0]!.x, CY, TT)[0], P(STACKS[1]!.x, CY, TT)[0], P((KX0 + KX1) / 2, CY, TT)[0]]
  const box = { x0: P(0, TD, 0)[0] - 10, x1: P(TW, 0, 0)[0] + 10 }
  let act = -1

  function pick(a: number) {
    if (a === act) return
    act = a
    const now = performance.now()
    coins.forEach((stack, i) => {
      for (const cn of stack) {
        const up = i === a
        tset(cn.z, up ? TT + lift + cn.k * (CT + SPREAD) : TT + cn.k * CT, now, (stack.length - 1 - cn.k) * STEP)
      }
    })
    tset(lean, a === 2 ? 0 : REST, now, 0)
    tset(rise, a === 2 ? lift : 0, now, 0)
    top.el.sil.classList.toggle("hi", a <= 0)
    coins[1]![coins[1]!.length - 1]!.el.sil.classList.toggle("hi", a === 1)
    face.classList.toggle("hi", a === 2)
    read.textContent = a < 0 ? "rest" : NAMES[a]!
    B.wake()
  }

  function hit([x]: Pt) {
    if (x < box.x0 || x > box.x1) return -1
    let best = 0
    centres.forEach((cx, i) => {
      if (Math.abs(cx - x) < Math.abs(centres[best]! - x)) best = i
    })

    return best
  }

  bag.add(pointer(stage, { move: (p) => pick(hit(p)), leave: () => pick(-1) }))
  bag.add(() => svg.replaceChildren())

  return {
    set: (v: number) => {
      lift = clamp(v, 0, 20)
    },
    destroy: bag.dispose
  }
}

export const pay: FigureDef = {
  name: "pay",
  means: "Three ways to pay on a tray, two stacks of coins and a card: the one under the pointer lifts.",
  rules: [1, 2, 4, 8],
  range: [8, 14, 20],
  tour: [[150, 130], [210, 150], [270, 170], null],
  mount
}
