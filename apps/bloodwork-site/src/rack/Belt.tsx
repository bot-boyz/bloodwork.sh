// A row of vessels on a conveyor belt, the part the desktop rack and the phone's vial row share: React renders the
// vessels (glass, cap, still blood and label, all text sized in em of the row's font, so a cell is 0.6em × 1.2em) and
// RowEngine (row.ts) moves them, while the WebGPU glyph pass draws their blood, the spilled drops and the spill pool on
// the canvas behind the glass. Without WebGPU each vessel shows still glyphs, cut to its level; under reduced motion
// vessels only fade in and out and the pointer and motion are ignored.

import { useCallback, useEffect, useRef, useState } from "react"
import { markerById, type MarkerId } from "../content"
import { AsciiLines, type Cell, heatTone } from "./Ascii"
import type { Renderer } from "./gpu"
import {
  CAP_ROWS,
  capLines,
  glassLines,
  inInterior,
  interiorRows,
  labelLines,
  levelFor,
  RAMP,
  restLevel,
  stillCell,
  type Vessel,
  vesselRows
} from "./layout"
import { RowEngine, type RowFit, type VialElements, type VialEntry } from "./row"
import { runLoop, watchRenderer } from "./runtime"

const textCells = (lines: readonly string[], tone: Cell["tone"]): Cell[][] =>
  lines.map((line) => [...line].map((ch) => ({ ch, tone })))

// Every interior cell gets a glyph (the engine cuts the block to the vessel's level): shaded for `level` below its
// surface, and as a full vessel above it, where a refill reaches.
const bloodCells = (v: Vessel, seed: number, selected: boolean, level: number): Cell[][] => {
  const rows = interiorRows(v)

  return Array.from({ length: rows }, (_, i) => {
    const row = rows - 1 - i

    return Array.from({ length: v.width - 2 }, (_, c) => {
      if (!inInterior(v, c, row)) return { ch: " ", tone: "none" }
      const cell = stillCell(v, c, row, row < Math.round(level * rows) ? level : 1, selected, seed)

      return { ch: RAMP.charAt(cell.glyph), tone: heatTone(cell.heat) }
    })
  })
}

/** One vessel on the belt. The engine positions and shows it; a new one stays hidden until its first frame. */
const VesselView = ({
  entry,
  index,
  vessel,
  padTop,
  labelMax,
  selected,
  placed,
  attach
}: {
  entry: VialEntry
  index: number
  vessel: Vessel
  padTop: number
  labelMax: number
  selected: boolean
  placed: boolean
  attach: (key: string, els: VialElements | undefined) => void
}) => {
  const tone = selected ? "on" : "glass"
  const width = vessel.width * 0.6
  const height = vesselRows(vessel) * 1.2
  const glass = [...capLines(vessel).map(() => ""), ...glassLines(vessel)]
  const rows = interiorRows(vessel)
  const level = selected ? levelFor(entry.marker, entry.marker) : restLevel(entry.marker)
  const clipTop = ((rows - Math.round(level * rows)) / rows) * 100

  const ref = useCallback(
    (root: HTMLDivElement | null) => {
      const find = (name: string) => root?.querySelector<HTMLElement>(`[data-part="${name}"]`)
      const [rotor, cap, glass, blood] = ["rotor", "cap", "glass", "blood"].map(find)
      attach(entry.key, root && rotor && cap && glass && blood ? { root, rotor, cap, glass, blood } : undefined)
    },
    [attach, entry.key]
  )

  return (
    <div
      ref={ref}
      data-vial={entry.marker}
      data-slot={index}
      data-level={level.toFixed(2)}
      data-state="idle"
      className="group absolute top-0 left-0 z-10"
      style={{
        width: `${width}em`,
        top: `${padTop}em`,
        opacity: placed ? 0 : undefined
      }}
    >
      <div data-part="rotor" className="relative" style={{ height: `${height}em`, transformOrigin: "50% 50%" }}>
        <pre data-part="glass" className="absolute inset-0 m-0">
          <AsciiLines lines={textCells(glass, tone)} />
        </pre>
        <pre data-part="cap" className="absolute top-0 left-0 m-0">
          <AsciiLines lines={textCells(capLines(vessel), tone)} />
        </pre>
        <pre
          data-part="blood"
          className="absolute m-0"
          style={{ left: "0.6em", top: `${CAP_ROWS * 1.2}em`, clipPath: `inset(${clipTop}% 0 0 0)` }}
        >
          <AsciiLines lines={bloodCells(vessel, index, selected, Math.round(level * rows) / rows)} />
        </pre>
      </div>
      <span
        data-label
        className={`absolute left-1/2 flex -translate-x-1/2 flex-col items-center whitespace-nowrap leading-[1.1] ${selected ? "text-bone" : "text-ash"}`}
        style={{ top: `calc(${height}em + 0.3em)` }}
      >
        {labelLines(markerById(entry.marker).name, labelMax).map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    </div>
  )
}

export type BeltProps = {
  selected: MarkerId
  active: boolean
  reduced: boolean
  onRenderer: (renderer: "webgpu" | "still") => void
}

// What differs between the rack and the row: how the belt fits its box, the vessel's width in cells, the gap above
// the vessels in em, the label's wrap width, the body rows before the first measure, and the listeners that move the
// blood (given the box and the engine; returns their removal).
export type BeltSpec = {
  // The box's size and font size in CSS px.
  readonly fit: (width: number, height: number, fontSize: number) => RowFit
  readonly vesselWidth: number
  readonly padTop: number
  readonly labelMax: number
  readonly serverBody: number
  readonly listen: (box: HTMLElement, engine: RowEngine) => () => void
}

/**
 * The belt the rack and the vial row share. No vessels until the engine runs: it sizes them to the box, so the
 * prerendered page leaves the box empty. `placed` is whether the engine is running (it places the vessels and says
 * which one is lit); `lit` is the lit marker.
 */
export const Belt = ({
  spec,
  selected,
  active,
  reduced,
  onRenderer,
  className,
  attrs
}: BeltProps & {
  spec: BeltSpec
  className: string
  attrs: Record<`data-${string}`, string>
}) => {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const [entries, setEntries] = useState<readonly VialEntry[]>([])

  const [body, setBody] = useState(spec.serverBody)
  const [placed, setPlaced] = useState(false)
  const [lit, setLit] = useState(selected)
  const [gpu, setGpu] = useState(false)
  const engineRef = useRef<RowEngine | undefined>(undefined)
  const elements = useRef(new Map<string, VialElements>())
  const live = useRef({ selected, entries })

  useEffect(() => {
    live.current = { selected, entries }
  }, [selected, entries])

  const attach = useCallback((key: string, els: VialElements | undefined) => {
    if (els) elements.current.set(key, els)
    else elements.current.delete(key)
    engineRef.current?.attach(key, els)
  }, [])

  useEffect(() => {
    engineRef.current?.setSelected(selected)
  }, [selected])

  useEffect(() => {
    const box = boxRef.current
    const canvas = canvasRef.current

    if (!active || !box || !canvas) return
    const start = live.current

    const fit = (width: number, height: number) =>
      spec.fit(width, height, Number.parseFloat(getComputedStyle(box).fontSize))

    const engine = new RowEngine({
      root: box,
      entries: start.entries,
      selected: start.selected,
      vesselWidth: spec.vesselWidth,
      fit,
      reduced,
      onList: (list, shown) => {
        setEntries(list)
        setLit(shown)
      }
    })

    engineRef.current = engine

    for (const [key, els] of elements.current) engine.attach(key, els)

    const measure = () => {
      engine.resize(box.clientWidth, box.clientHeight)
      setBody(fit(box.clientWidth, box.clientHeight).body)
    }

    measure()
    setPlaced(true)
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    const unlisten = spec.listen(box, engine)
    const stopLoop = runLoop(box, (now, dt) => engine.tick(now, dt))

    const show = (renderer: Renderer | undefined) => {
      engine.setRenderer(renderer)
      setGpu(renderer !== undefined)
      onRenderer(renderer ? "webgpu" : "still")
    }

    if (reduced) show(undefined)
    const stopRenderer = reduced ? undefined : watchRenderer(canvas, show)

    return () => {
      stopLoop()
      stopRenderer?.()
      observer.disconnect()
      unlisten()
      engineRef.current = undefined
      setPlaced(false)
      setGpu(false)
      onRenderer("still")
    }
  }, [active, reduced, onRenderer, spec])

  const vessel: Vessel = { width: spec.vesselWidth, body }

  return (
    <div ref={boxRef} {...attrs} className={className}>
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      <div className={gpu ? "[&_[data-part=blood]]:invisible" : undefined}>
        {entries.map((entry, index) => (
          <VesselView
            key={entry.key}
            entry={entry}
            index={index}
            vessel={vessel}
            padTop={spec.padTop}
            labelMax={spec.labelMax}
            selected={entry.marker === (placed ? lit : selected)}
            placed={placed}
            attach={attach}
          />
        ))}
      </div>
    </div>
  )
}
