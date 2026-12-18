import { type FigureDef, HL, type Pt3, type Stage } from "./hairline/kernel.js"

/**
 * Connect: a hub with one round socket on its lid, and a plug hanging over it on its cord. While the pointer is over
 * the figure the plug drops in and seats, and the socket's bright rim passes to the plug; when it leaves, the plug
 * lifts back out. The cord runs over to the agent, a small puck on the floor behind, so it bends as the plug moves.
 */
const { Cam, circ, facing, fit, mk, open, place, pointer, poly, prism, proj, put, register, ringAt, rrect, solid } = HL

const { disposer, spring, stepS } = HL

const HUB = 64,
  HH = 20,
  CX = HUB / 2,
  CY = HUB / 2,
  SR = 13,
  PR = 11,
  PH = 20,
  BR = 4,
  BH = 7,
  PRONG = 9

const SEATED = HH,
  REST = HH + 30

const AX = 96,
  AY = -76,
  AW = 30,
  AH = 12

const END: Pt3 = [AX + AW / 2, AY + AW / 2, AH]

// The agent, a puck behind the hub where the cord comes from (painted first, as it is farther back); the hub, a rounded
// block with its socket a recess in the lid with two slots and three status lights on its face; and the plug, two
// prongs under a round body, a boot on top and the cord from the boot to a fixed point overhead. `at(r, b)` is a ring of
// radius r around the socket's centre and the one `b` inside it.
// `aim` runs on every pointer move; only a change between in and out does anything.
function mount({ stage, svg, read }: Stage) {
  const bag = disposer()
  const C = Cam(45, 0.5, 1.9)
  fit(
    C,
    [
      [0, 0, 0],
      [HUB, HUB, 0],
      [HUB, 0, 0],
      [0, HUB, 0],
      [CX, CY, REST + PH + BH + 30],
      [AX + AW, AY, 0],
      [AX + AW, AY + AW, 0]
    ],
    200,
    166
  )
  const P = proj(C)
  const front = facing(C)

  const g = mk("g", {}, svg)

  const [ar, ai] = [
    rrect(AX, AY, AX + AW, AY + AW, 9, 5),
    rrect(AX + 1.6, AY + 1.6, AX + AW - 1.6, AY + AW - 1.6, 7.4, 5)
  ]

  put(solid(g), prism(P, front, ar, ai, 0, AH))
  const [hr, hi] = [rrect(0, 0, HUB, HUB, 10, 6), rrect(2, 2, HUB - 2, HUB - 2, 8, 6)]
  put(solid(g), prism(P, front, hr, hi, 0, HH))

  for (let k = 0; k < 3; k++) {
    place(mk("circle", { r: 1.5, class: "dot off" }, g), P(HUB, 14 + k * 7, HH * 0.5))
  }

  const ring = (r: number) => circ(r, 40).map((q) => ({ ...q, u: q.u + CX, v: q.v + CY }))
  const at = (r: number, b: number) => [ring(r), ring(r - b)] as const

  const [socket, well] = at(SR, 2.2)
  const rim = mk("path", { d: poly(ringAt(P, socket, HH)), class: "nf hi" }, g)
  mk(
    "path",
    {
      d: open(
        ringAt(
          P,
          well.filter((q) => !front(q)),
          HH - 1.6
        )
      ),
      class: "nf lo"
    },
    g
  )

  for (const dx of [-4.5, 4.5]) {
    mk("path", { d: poly(ringAt(P, rrect(CX + dx - 1, CY - 3.2, CX + dx + 1, CY + 3.2, 1, 3), HH)), class: "nf" }, g)
  }

  const cord = mk("path", { class: "nf sil" }, g)
  const prongs = [-4.5, 4.5].map(() => solid(g))
  const body = solid(g)
  const boot = solid(g)

  const [br, bi] = at(PR, 1.4)
  const [tr, ti] = at(BR, 0.8)

  const z = spring(REST)
  let drawn = Number.NaN

  function draw(zp: number) {
    if (zp === drawn) return
    drawn = zp
    ;[-4.5, 4.5].forEach((dx, k) => {
      const lo = Math.max(zp - PRONG, HH)
      const ring = rrect(CX + dx - 0.8, CY - 2.6, CX + dx + 0.8, CY + 2.6, 0.6, 2)
      put(prongs[k]!, lo < zp - 0.2 ? prism(P, front, ring, null, lo, zp) : { sil: "", crease: "" })
    })
    put(body, prism(P, front, br!, bi!, zp, zp + PH))
    put(boot, prism(P, front, tr!, ti!, zp + PH, zp + PH + BH))
    const s = P(CX, CY, zp + PH + BH)
    const c1 = P(CX, CY, zp + PH + BH + 36)
    const c2 = P(END[0], END[1], END[2] + 60)
    const e = P(END[0], END[1], END[2])
    const pts: [number, number][] = []

    for (let i = 0; i <= 32; i++) {
      const t = i / 32
      const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
      pts.push([a * s[0] + b * c1[0] + c * c2[0] + d * e[0], a * s[1] + b * c1[1] + c * c2[1] + d * e[1]])
    }

    cord.setAttribute("d", open(pts))
  }

  const B = register(stage, (dt) => {
    const moving = stepS(z, dt)
    draw(z.x)

    return moving
  })

  bag.add(B.unregister)

  let last: boolean | undefined

  function aim(seated: boolean) {
    if (seated === last) return
    last = seated
    z.t = seated ? SEATED : REST
    rim.classList.toggle("hi", !seated)
    body.sil.classList.toggle("hi", seated)
    read.textContent = seated ? "seated" : "rest"
    B.wake()
  }

  bag.add(pointer(stage, { move: () => aim(true), leave: () => aim(false) }))
  bag.add(() => svg.replaceChildren())

  return {
    set: () => undefined,
    destroy: bag.dispose
  }
}

export const connect: FigureDef = {
  name: "connect",
  means: "A plug over a hub's socket: with the pointer over it, the plug drops in and seats.",
  rules: [1, 3, 5, 8],
  range: [110, 160, 220],
  tour: [[300, 70], [230, 150], [205, 185], null],
  mount
}
