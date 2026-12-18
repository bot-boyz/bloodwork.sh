import { useEffect, useRef } from "react"
import { type FigureDef, HL, type Pt } from "./hairline/kernel.js"

// Mounts one Hairline figure the way the package's host does: the stage gets `data-hairline` (the kernel's sheet styles
// it), an svg in the 400 × 320 viewBox, and a read-out the figure writes to, which nothing shows. The palette is the
// kernel's dark theme in our colours: bone silhouettes, a dim bone for plates' medium strokes and creases, arterial the
// one highlight. With no one pointing at it, the figure plays on its own (`idle`); under reduced motion it rests.
const PALETTE: Record<`--hairline-${string}`, string> = {
  "--hairline-plate": "var(--void)",
  "--hairline-edge": "var(--bone)",
  "--hairline-mid": "#6b6162",
  "--hairline-lo": "#4a3f40",
  "--hairline-hi": "var(--arterial)",
  "--hairline-stroke": "1.4"
}

// How a figure plays on its own. `toggle` (an on/off figure) points at its tour's last stop for TOGGLE_MS, then
// leaves for as long; `steps` (a progressive one) moves through its tour's stops, a leave included, one every STEP_MS.
// `delay` staggers figures against each other.
export type Idle = { kind: "toggle" | "steps"; delay: number }

const TOGGLE_MS = 3000

const STEP_MS = 1200

// After a real pointer leaves, or focus moves out, the figure waits this long before playing again.
const RESUME_MS = 2000

const isPoint = (stop: Pt | null): stop is Pt => stop !== null

// The idle schedule: the stops it visits in turn (null leaves) and how long it holds each.
const schedule = (figure: FigureDef, idle: Idle): { stops: (Pt | null)[]; hold: number } => {
  const tour = figure.tour ?? HL.LAP

  if (idle.kind === "steps") return { stops: tour, hold: STEP_MS }

  return { stops: [tour.filter(isPoint).at(-1) ?? [200, 160], null], hold: TOGGLE_MS }
}

// Plays the figure with synthetic mouse events on its stage, which the kernel's pointer handlers read like a real
// mouse. It holds while a real pointer is on the stage or focus is in it, and while the stage is off screen; returns
// its removal.
const playIdle = (stage: HTMLDivElement, figure: FigureDef, idle: Idle) => {
  const { stops, hold } = schedule(figure, idle)
  let i = 0
  let timer = 0
  let visible = false
  let held = false
  let pointing = false

  const send = (stop: Pt | null) => {
    const r = stage.getBoundingClientRect()

    if (stop === null) {
      if (pointing) stage.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }))
      pointing = false

      return
    }

    pointing = true
    stage.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerType: "mouse",
        clientX: r.left + (stop[0] / 400) * r.width,
        clientY: r.top + (stop[1] / 320) * r.height
      })
    )
  }

  const next = () => {
    send(stops[i] ?? null)
    i = (i + 1) % stops.length
    timer = window.setTimeout(next, hold)
  }

  const update = (wait: number) => {
    window.clearTimeout(timer)

    if (visible && !held && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      timer = window.setTimeout(next, wait)
    else if (!held) send(null)
  }

  const take = (e: Event) => {
    if (!e.isTrusted) return
    held = true
    pointing = false
    window.clearTimeout(timer)
  }

  const give = (e: Event) => {
    if (!e.isTrusted || stage.contains(document.activeElement)) return
    held = false
    i = 0
    update(RESUME_MS)
  }

  const events = [
    ["pointerenter", take],
    ["pointerdown", take],
    ["focusin", take],
    ["pointerleave", give],
    ["focusout", give]
  ] as const

  for (const [name, listener] of events) stage.addEventListener(name, listener)

  const seen = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false
    update(idle.delay)
  })

  seen.observe(stage)

  return () => {
    seen.disconnect()
    window.clearTimeout(timer)

    for (const [name, listener] of events) stage.removeEventListener(name, listener)
  }
}

// Draws the figure in its stage; returns its removal.
const mountFigure = (stage: HTMLDivElement, figure: FigureDef, idle: Idle) => {
  HL.inject(document)
  const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, stage)
  const handle = figure.mount({ stage, svg, read: { textContent: null } }, figure.range[1])
  const stop = playIdle(stage, figure, idle)

  return () => {
    stop()
    handle.destroy()
    svg.remove()
  }
}

// The figure is drawn only once its stage nears the screen (its box holds the space until then), so the page's figures
// cost nothing at load.
export const Hairline = ({ figure, idle }: { figure: FigureDef; idle: Idle }) => {
  const ref = useRef<HTMLDivElement>(null)
  const { kind, delay } = idle

  useEffect(() => {
    const stage = ref.current

    if (!stage) return
    let unmount: (() => void) | undefined

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        near.disconnect()
        unmount = mountFigure(stage, figure, { kind, delay })
      },
      { rootMargin: "200px" }
    )

    near.observe(stage)

    return () => {
      near.disconnect()
      unmount?.()
    }
  }, [figure, kind, delay])

  return (
    <div
      ref={ref}
      data-hairline={figure.name}
      data-hairline-theme="dark"
      role="img"
      aria-label={figure.means}
      className="relative block aspect-[5/4] w-full touch-pan-y select-none"
      style={PALETTE}
    />
  )
}
