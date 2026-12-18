import { type FigureDef, HL, type Pt, type Stage } from "./hairline/kernel.js"

/**
 * Quote: a receipt printer with a printed ticket standing out of the slot in its lid, its total under a dashed rule
 * in the bright stroke. While the pointer is over the figure the ticket sinks back into the printer on a spring, line
 * by line, and the bright stroke passes to its torn edge; when the pointer leaves, it rises out again.
 */
const { Cam, facing, fit, mk, open, place, pointer, poly, prism, proj, rad, register, rings, seg, solid } = HL

const { disposer, put, spring, stepS } = HL

const PW = 72,
  PD = 48,
  PH = 24,
  SY = 17,
  X0 = 14,
  X1 = 58,
  LEAN = 10

const ROW = 7,
  ROWS = [24, 16, 20, 12, 18],
  RULE = 8 + ROWS.length * ROW,
  TOTAL = RULE + 7,
  LMAX = TOTAL + 9

const LMIN = 23

// The printer, a rounded body with the slot across its lid, a feed button and a light on its face; the ticket, its back
// for the paper's thickness and its face with a torn top edge (a shallow zigzag), then what's printed on it; and the
// slot's near lip over the ticket's foot.
// `aim` runs on every pointer move; only a change between in and out does anything.
function mount({ stage, svg, read }: Stage) {
  const bag = disposer()
  const C = Cam(45, 0.5, 2.5)
  const s = Math.sin(rad(LEAN))
  const c = Math.cos(rad(LEAN))
  const w = (u: number, v: number, t = 0): Pt => P(u, SY - v * s - t * c, PH + v * c - t * s)
  fit(
    C,
    [
      [0, 0, 0],
      [PW, PD, 0],
      [PW, 0, 0],
      [0, PD, 0],
      [X0, SY - LMAX * s, PH + LMAX * c]
    ],
    200,
    166
  )
  const P = proj(C)
  const front = facing(C)

  const g = mk("g", {}, svg)
  const [br, bi] = rings(0, 0, PW, PD, 11, 2)
  put(solid(g), prism(P, front, br, bi, 0, PH))
  mk(
    "path",
    {
      d: poly([P(X0 - 3, SY - 2, PH), P(X1 + 3, SY - 2, PH), P(X1 + 3, SY + 2, PH), P(X0 - 3, SY + 2, PH)]),
      class: "nf lo"
    },
    g
  )
  mk(
    "path",
    {
      d: poly(
        Array.from({ length: 24 }, (_, k) =>
          P(PW, PD - 12 + 4 * Math.cos((k / 24) * 6.283), PH * 0.45 + 4 * Math.sin((k / 24) * 6.283))
        )
      ),
      class: "nf"
    },
    g
  )
  place(mk("circle", { r: 1.5, class: "dot off" }, g), P(PW, PD - 24, PH * 0.45))

  const back = mk("path", { class: "lo" }, g)
  const face = mk("path", { class: "sil" }, g)
  const tear = mk("path", { class: "nf hi" }, g)
  const rows = ROWS.map(() => mk("path", { class: "nf" }, g))
  const rule = mk("path", { class: "nf dash" }, g)
  const total = mk("path", { class: "nf" }, g)
  mk("path", { d: open([P(X0 - 3, SY + 2, PH), P(X1 + 3, SY + 2, PH)]), class: "nf" }, g)

  const len = spring(LMAX)
  let drawn = Number.NaN

  const tornEdge = (v: number, t = 0) =>
    Array.from({ length: 19 }, (_, k) => w(X1 - (k * (X1 - X0)) / 18, v - (k % 2) * 0.8, t))

  function draw(L: number) {
    if (L === drawn) return
    drawn = L
    back.setAttribute("d", poly([w(X0, 0, 1.2), w(X1, 0, 1.2), ...tornEdge(L, 1.2)]))
    face.setAttribute("d", poly([w(X0, 0), w(X1, 0), ...tornEdge(L)]))
    tear.setAttribute("d", open(tornEdge(L)))
    ROWS.forEach((width, i) => {
      const v = L - 8 - i * ROW
      rows[i]!.setAttribute(
        "d",
        v > 2 ? seg(w(X0 + 4, v), w(X0 + 4 + width, v)) + seg(w(X1 - 10, v), w(X1 - 4, v)) : ""
      )
    })
    rule.setAttribute("d", L - RULE > 2 ? seg(w(X0 + 4, L - RULE), w(X1 - 4, L - RULE)) : "")
    const vt = L - TOTAL
    total.setAttribute("d", vt > 2 ? seg(w(X0 + 4, vt), w(X0 + 16, vt)) + seg(w(X1 - 16, vt), w(X1 - 4, vt)) : "")
  }

  const B = register(stage, (dt) => {
    const moving = stepS(len, dt)
    draw(len.x)

    return moving
  })

  bag.add(B.unregister)

  let last: boolean | undefined

  function aim(inside: boolean) {
    if (inside === last) return
    last = inside
    len.t = inside ? LMIN : LMAX
    tear.classList.toggle("hi", inside)
    total.classList.toggle("hi", !inside)
    read.textContent = inside ? "in" : "rest"
    B.wake()
  }

  aim(false)
  bag.add(pointer(stage, { move: () => aim(true), leave: () => aim(false) }))
  bag.add(() => svg.replaceChildren())

  return {
    set: () => undefined,
    destroy: bag.dispose
  }
}

export const quote: FigureDef = {
  name: "quote",
  means: "A receipt printer with a printed ticket out; under the pointer, the ticket sinks back in.",
  rules: [1, 3, 4, 5],
  range: [70, 100, 140],
  tour: [[200, 120], [210, 80], [200, 40], null],
  mount
}
