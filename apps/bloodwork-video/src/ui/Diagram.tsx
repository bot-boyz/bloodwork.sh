import type { ReactNode } from "react"
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { Frame } from "./Frame"
import { progress, rise } from "./motion"

// The diagrams' parts, in the site's graph-frame language: a node is a Frame (dashed vein edge, `+` corners, its name
// in brackets on the top edge), a wire is a dashed vein hairline that a small arterial square runs along, once, when
// the wire comes in. Everything is placed in the 1920×1080 frame's own pixels.

export type Box = { x: number; y: number; w: number; h: number }

export const Node = ({
  box,
  title,
  at,
  surface = C.crypt,
  children
}: {
  box: Box
  title: string
  at: number
  surface?: string
  children?: ReactNode
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <Frame
      title={title}
      surface={surface}
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        padding: "30px 22px 16px",
        boxSizing: "border-box",
        fontFamily: SANS,
        fontSize: 21,
        lineHeight: 1.35,
        color: C.bone,
        ...rise(frame, fps, at)
      }}
    >
      {children}
    </Frame>
  )
}

/** A line of small mono text inside a node. */
export const Mono = ({ children, color = C.ash }: { children: ReactNode; color?: string }) => (
  <div style={{ fontFamily: MONO, fontSize: 17, lineHeight: 1.45, color }}>{children}</div>
)

export type Wire = {
  from: readonly [number, number]
  to: readonly [number, number]
  at: number
  label?: string
  /** Where the label sits along the wire, 0 to 1. */
  labelAt?: number
}

export const Wires = ({ wires }: { wires: readonly Wire[] }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      {wires.map((wire) => {
        const [x1, y1] = wire.from
        const [x2, y2] = wire.to
        const drawn = progress(frame, fps, wire.at, 0.5)
        const run = progress(frame, fps, wire.at + 0.3, 0.9)
        const px = x1 + (x2 - x1) * run
        const py = y1 + (y2 - y1) * run
        const t = wire.labelAt ?? 0.5

        return (
          <g key={`${x1},${y1},${x2},${y2}`} opacity={drawn}>
            <line
              x1={x1}
              y1={y1}
              x2={x1 + (x2 - x1) * drawn}
              y2={y1 + (y2 - y1) * drawn}
              stroke={C.ash}
              strokeOpacity={0.55}
              strokeWidth={1.5}
              strokeDasharray="2 5"
            />
            <rect x={px - 4} y={py - 4} width={8} height={8} fill={C.arterial} opacity={run > 0 && run < 1 ? 1 : 0} />
            {wire.label ? (
              <text
                x={x1 + (x2 - x1) * t}
                y={y1 + (y2 - y1) * t - 10}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize={16}
                fill={C.ash}
                stroke={C.void}
                strokeWidth={6}
                paintOrder="stroke"
              >
                {wire.label}
              </text>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}

/** A diagram scene: its kicker and title top left, then its nodes and wires. */
export const DiagramScene = ({ kicker, title, children }: { kicker: string; title: string; children: ReactNode }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <AbsoluteFill style={{ background: C.void, fontFamily: SANS, color: C.bone }}>
      <div style={{ position: "absolute", left: 120, top: 64, ...rise(frame, fps, 0.1) }}>
        <p style={{ margin: 0, fontFamily: MONO, fontSize: 22, color: C.arterial }}>{kicker}</p>
        <h2 style={{ margin: "12px 0 0", fontWeight: 500, fontSize: 48, letterSpacing: "-0.01em" }}>{title}</h2>
      </div>
      {children}
    </AbsoluteFill>
  )
}
