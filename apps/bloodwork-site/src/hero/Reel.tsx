import { type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from "react"
import { reelsHeld } from "./autoplay"

export type ReelItem = { readonly id: string; readonly label: string; readonly icon?: ReactNode }

type ReelProps = {
  // The accessible name, e.g. "Agent".
  label: string
  items: readonly ReelItem[]
  // The selected item, from the selection store.
  index: number
  onChange: (index: number) => void
  // Auto-advance: every `period` ms, starting `delay` ms after mount.
  period: number
  delay: number
}

// How far a row sits from the selected one (in em of the headline) and how big it's drawn. The nearest neighbours fit
// in the headline's leading; the next ones are only there to fade in from.
const NEAR = 0.76

const FAR = 0.45

const NEIGHBOUR_SCALE = 0.38

// Rows rendered on each side of the selected one: the visible neighbour, plus the ones fading in and out.
const WINDOW = 3

// After someone uses a reel it stops advancing on its own for this long.
const IDLE_MS = 10_000

const mod = (value: number, size: number): number => ((value % size) + size) % size

const offsetOf = (distance: number): number =>
  distance === 0 ? 0 : Math.sign(distance) * (NEAR + (Math.abs(distance) - 1) * FAR)

const opacityOf = (distance: number): number => {
  const away = Math.abs(distance)

  if (away === 0) return 1

  return away === 1 ? 0.75 : 0
}

const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// One slot-machine reel in the hero's headline: the selected item in a bracketed frame, its neighbours dimmed above and
// below. It advances on its own, and turns with a click on a neighbour, the wheel, a vertical swipe or the arrow keys;
// using it pauses the auto-advance for a while. For assistive tech it's a listbox of every item.
//
// Its only text node is the selected item's, in the frame's (invisible) sizer: the brackets, the rows and the options'
// names are drawn from attributes (CSS `content: attr()`, `aria-label`), so the page's text, as an agent's fetcher
// extracts it, reads "hey Claude, let’s test my ApoB." rather than every item of both reels.
//
// `pos` counts steps without wrapping (the selected item is `pos mod n`), and each row is keyed by its unwrapped index,
// so moving from the last item to the first slides one row like any other step. When the store changes from elsewhere
// (another copy of the selection), the reel turns the short way to it.
//
// Auto-advance: the first turn comes `delay` ms in, then one every `period` ms; a beat is skipped while the reel is
// paused, hovered, held, hidden, off screen or in a window without focus (so the belt has no queue of turns to play
// through on return), and under reduced motion (where rows also swap without sliding). The wheel turns the reel while
// the pointer is over it (a non-passive listener, so the page doesn't scroll too). On touch, a vertical swipe of about a
// row turns one step, and the click that ends a swipe doesn't also pick a row. A click on a visible neighbour turns to
// it, as does a screen reader's click on an option (the short way round, as the rack's belt goes). Each item's width is
// measured, again when the fonts load or the size changes, so the frame can ease between them.
export const Reel = ({ label, items, index, onChange, period, delay }: ReelProps) => {
  const size = items.length
  const id = useId()
  const root = useRef<HTMLSpanElement>(null)
  const measures = useRef<HTMLSpanElement>(null)
  const posRef = useRef(index)
  const [pos, setPos] = useState(index)
  const [widths, setWidths] = useState<readonly number[] | null>(null)
  const pausedUntil = useRef(0)
  const hovered = useRef(false)
  const visible = useRef(true)
  const selected = mod(pos, size)

  const moveTo = (next: number) => {
    posRef.current = next
    setPos(next)
    onChange(mod(next, size))
  }

  const step = (delta: number, byUser: boolean) => {
    if (byUser) pausedUntil.current = Date.now() + IDLE_MS

    moveTo(posRef.current + delta)
  }

  const stepFromEffect = useEffectEvent(step)

  useEffect(() => {
    const current = mod(posRef.current, size)

    if (current === index) return

    let delta = index - current

    if (delta > size / 2) delta -= size

    if (delta < -size / 2) delta += size
    posRef.current += delta
    setPos(posRef.current)
  }, [index, size])

  useEffect(() => {
    const element = root.current

    if (!element) return

    const observer = new IntersectionObserver(([entry]) => {
      visible.current = entry?.isIntersecting ?? true
    })

    const startAt = Date.now() + delay - period

    pausedUntil.current = Math.max(pausedUntil.current, startAt)
    observer.observe(element)

    const interval = setInterval(() => {
      const disabled =
        Date.now() < pausedUntil.current ||
        hovered.current ||
        !visible.current ||
        reelsHeld() ||
        document.hidden ||
        !document.hasFocus() ||
        reducedMotion()

      if (!disabled) stepFromEffect(1, false)
    }, period)

    return () => {
      observer.disconnect()
      clearInterval(interval)
    }
  }, [period, delay])

  useEffect(() => {
    const element = root.current

    if (!element) return

    let travel = 0
    let last = 0

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      travel += event.deltaY

      const now = performance.now()

      if (Math.abs(travel) < 24 || now - last < 160) return

      stepFromEffect(Math.sign(travel), true)
      travel = 0
      last = now
    }

    element.addEventListener("wheel", onWheel, { passive: false })

    return () => element.removeEventListener("wheel", onWheel)
  }, [])

  useEffect(() => {
    const box = measures.current

    if (!box) return

    const measure = () => setWidths(Array.from(box.children, (child) => child.getBoundingClientRect().width))
    const observer = new ResizeObserver(measure)

    for (const child of box.children) observer.observe(child)
    void document.fonts.ready.then(measure)

    return () => observer.disconnect()
  }, [])

  const swipe = useRef<{ y: number; moved: boolean } | null>(null)

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
      Home: -selected,
      End: size - 1 - selected
    }

    const delta = keys[event.key]

    if (delta === undefined) return

    event.preventDefault()

    if (delta !== 0) step(delta, true)
  }

  const rows = Array.from({ length: WINDOW * 2 + 1 }, (_, i) => pos - WINDOW + i)
  const width = widths?.[selected]

  return (
    <span
      ref={root}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-${selected}`}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        if (!(event.target instanceof Element) || swipe.current?.moved) return

        const distance = Number(event.target.closest("[data-distance]")?.getAttribute("data-distance"))
        const option = event.target.closest("[data-index]")?.getAttribute("data-index")

        if (distance) step(distance, true)
        else if (option) {
          const delta = mod(Number(option) - selected, size)
          step(delta > size / 2 ? delta - size : delta, true)
        }
      }}
      onPointerEnter={() => {
        hovered.current = true
      }}
      onPointerLeave={() => {
        hovered.current = false
      }}
      onPointerDown={(event) => {
        if (event.pointerType === "touch") swipe.current = { y: event.clientY, moved: false }
      }}
      onPointerMove={(event) => {
        const touch = swipe.current

        if (!touch) return

        const travel = touch.y - event.clientY

        if (Math.abs(travel) < 28) return

        step(Math.sign(travel), true)
        swipe.current = { y: event.clientY, moved: true }
      }}
      onPointerUp={() => {
        setTimeout(() => {
          swipe.current = null
        })
      }}
      className="relative inline-flex touch-pan-x select-none items-baseline px-[0.12em] align-baseline leading-[1.15] outline-offset-4"
    >
      <span aria-hidden="true" className="font-normal text-blood">
        <Drawn text="[" />
      </span>
      <span
        aria-hidden="true"
        className="relative inline-block transition-[width] duration-[420ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        style={{ width }}
      >
        <span className="invisible inline-flex items-baseline whitespace-nowrap px-[0.04em]">
          <Face item={items[selected]} text />
        </span>
        {rows.map((row) => {
          const distance = row - pos
          const near = Math.abs(distance) === 1

          return (
            <span
              key={row}
              data-distance={near ? distance : undefined}
              className={`absolute top-0 left-1/2 inline-flex transition-[transform,opacity,color] duration-[420ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none items-baseline whitespace-nowrap px-[0.04em] ${
                distance === 0 ? "text-bone" : "text-ash"
              } ${near ? "pointer-events-auto cursor-pointer hover:text-bone" : "pointer-events-none"}`}
              style={{
                transform: `translate(-50%, ${offsetOf(distance)}em) scale(${distance === 0 ? 1 : NEIGHBOUR_SCALE})`,
                opacity: opacityOf(distance)
              }}
            >
              <Face item={items[mod(row, size)]} />
            </span>
          )
        })}
        <span ref={measures} className="invisible absolute top-0 left-0 flex size-0 flex-col overflow-hidden">
          {items.map((item) => (
            <span key={item.id} className="inline-flex w-max items-baseline whitespace-nowrap px-[0.04em]">
              <Face item={item} />
            </span>
          ))}
        </span>
      </span>
      <span aria-hidden="true" className="font-normal text-blood">
        <Drawn text="]" />
      </span>
      {items.map((item, i) => (
        <span
          key={item.id}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === selected}
          aria-label={item.label}
          tabIndex={-1}
          className="sr-only"
          data-index={i}
        />
      ))}
    </span>
  )
}

// Text drawn by CSS from an attribute: visible, but not a text node, so text extraction doesn't read it.
const Drawn = ({ text }: { text: string }) => <span data-text={text} className="before:content-[attr(data-text)]" />

// An item's icon and label; the label is a text node only for `text` (the sizer's, the reel's one copy of its word).
const Face = ({ item, text = false }: { item: ReelItem | undefined; text?: boolean }) =>
  item ? (
    <>
      {item.icon}
      {text ? item.label : <Drawn text={item.label} />}
    </>
  ) : null
