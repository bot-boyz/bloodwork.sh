import { type FigureDef, HL, type Pt, type Stage } from "./hairline/kernel.js"

/**
 * Confirm: an envelope lying sealed, its flap shut and a seal on the flap's tip. While the pointer is over the figure
 * the flap swings open about its hinge on a spring; past upright, a card rises out of the envelope, and fully open, the
 * card's box is ticked, which takes the bright stroke from the seal. When the pointer leaves, it closes again.
 */
const { Cam, clamp, facing, fillet, fit, flatDot, mk, open, place, pointer, poly, prism, proj, rad, rings } = HL

const { disposer, put, register, seg, solid, spring, stepS } = HL

const EW = 84,
  ED = 56,
  ET = 4,
  FD = 36,
  CY = 9,
  CX0 = 10,
  CX1 = EW - 10,
  CH = 42,
  OPEN = 165,
  SNAP = 140

const FLAP: Pt[] = fillet(
  [
    [0, 0],
    [EW, 0],
    [EW / 2, FD]
  ],
  [2, 2, 5]
)

const CARD: Pt[] = fillet(
  [
    [CX0, 0],
    [CX1, 0],
    [CX1, CH],
    [CX0, CH]
  ],
  [0, 0, 3, 3]
)

// The envelope, a thin rounded plate with the two folds of its back meeting under the flap; the card upright in its
// mouth (its face, two lines of terms, the box and its tick); and the flap and its seal, moved behind the card once it
// swings past upright.
// `aim` runs on every pointer move; only a change between in and out does anything.
function mount({ stage, svg, read }: Stage) {
  const bag = disposer()
  const C = Cam(45, 0.5, 2.7)
  fit(
    C,
    [
      [0, 0, 0],
      [EW, ED, 0],
      [EW, 0, 0],
      [0, ED, 0],
      [CX0, CY, ET + CH],
      [EW / 2, -FD * 0.97, ET + FD * 0.26]
    ],
    200,
    166
  )
  const P = proj(C)
  const front = facing(C)

  const g = mk("g", {}, svg)
  const [er, ei] = rings(0, 0, EW, ED, 4, 1.2)
  put(solid(g), prism(P, front, er, ei, 0, ET))
  mk(
    "path",
    { d: seg(P(0, ED, ET), P(EW / 2, ED * 0.5, ET)) + seg(P(EW, ED, ET), P(EW / 2, ED * 0.5, ET)), class: "nf lo" },
    g
  )
  mk("path", { d: open([P(CX0, CY, ET), P(CX1, CY, ET)]), class: "nf lo" }, g)

  const card = mk("g", {}, g)
  const face = mk("path", { class: "sil" }, card)
  const terms = mk("path", { class: "nf lo" }, card)
  const box = mk("path", { class: "nf" }, card)
  const tick = mk("path", { class: "nf" }, card)
  const flap = mk("g", {}, g)
  const lid = mk("path", { class: "sil" }, flap)
  const seal = flatDot(flap, C, 2.2, "dot")

  const th = spring(0)
  let drawn = Number.NaN
  let behind = false

  function draw(t: number) {
    if (t === drawn) return
    drawn = t
    const s = Math.sin(rad(t))
    const c = Math.cos(rad(t))
    lid.setAttribute("d", poly(FLAP.map(([u, w]) => P(u, w * c, ET + w * s))))
    place(seal, P(EW / 2, (FD - 5) * c, ET + (FD - 5) * s + 0.6))

    if (t > 90 !== behind) {
      behind = t > 90

      if (behind) card.before(flap)
      else card.after(flap)
    }

    const h = CH * clamp((t - 80) / (OPEN - 80), 0, 1)
    const w = (u: number, v: number) => P(u, CY, ET + v - (CH - h))
    const shown = (v: number) => v - (CH - h) > 1
    face.setAttribute("d", h > 1 ? poly(CARD.map(([u, v]) => w(u, Math.max(v, CH - h)))) : "")
    terms.setAttribute(
      "d",
      [CH - 10, CH - 16, CH - 22]
        .filter(shown)
        .map((v) => seg(w(CX0 + 22, v), w(CX1 - 6, v)))
        .join("")
    )
    box.setAttribute(
      "d",
      shown(CH - 15) ? poly([w(CX0 + 6, CH - 7), w(CX0 + 15, CH - 7), w(CX0 + 15, CH - 16), w(CX0 + 6, CH - 16)]) : ""
    )
    tick.setAttribute(
      "d",
      t > SNAP ? open([w(CX0 + 7.5, CH - 11.5), w(CX0 + 10, CH - 14.5), w(CX0 + 14.5, CH - 8)]) : ""
    )
  }

  const B = register(stage, (dt) => {
    const moving = stepS(th, dt)
    draw(th.x)

    return moving
  })

  bag.add(B.unregister)

  let last: boolean | undefined

  function aim(ticked: boolean) {
    if (ticked === last) return
    last = ticked
    th.t = ticked ? OPEN : 0
    tick.classList.toggle("hi", ticked)
    seal.classList.toggle("m", ticked)
    read.textContent = ticked ? "ticked" : "rest"
    B.wake()
  }

  bag.add(pointer(stage, { move: () => aim(true), leave: () => aim(false) }))
  bag.add(() => svg.replaceChildren())

  return {
    set: () => undefined,
    destroy: bag.dispose
  }
}

export const confirm: FigureDef = {
  name: "confirm",
  means: "An envelope opens under the pointer; a card rises from it with its box ticked.",
  rules: [1, 3, 5, 6],
  range: [110, 150, 200],
  tour: [[320, 80], [250, 140], [200, 175], null],
  mount
}
