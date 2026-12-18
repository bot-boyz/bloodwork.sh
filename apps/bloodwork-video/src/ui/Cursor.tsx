import { interpolate, useCurrentFrame, useVideoConfig } from "remotion"
import { C } from "../brand"
import { progress } from "./motion"

// A pointer that glides from `from` to `to` (px in its scene) and presses at `click` seconds.
export const Cursor = ({
  from,
  to,
  start,
  click
}: {
  from: readonly [number, number]
  to: readonly [number, number]
  start: number
  click: number
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = progress(frame, fps, start, click - start - 0.15)

  const press = interpolate(frame, [click * fps, (click + 0.08) * fps, (click + 0.2) * fps], [1, 0.82, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp"
  })

  return (
    <svg
      width={36}
      height={44}
      viewBox="0 0 18 22"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        translate: `${from[0] + (to[0] - from[0]) * p}px ${from[1] + (to[1] - from[1]) * p}px`,
        scale: String(press),
        transformOrigin: "0 0",
        opacity: progress(frame, fps, start - 0.2, 0.2) * (1 - progress(frame, fps, click + 0.6, 0.3)),
        zIndex: 10
      }}
    >
      <path d="M1 1 L1 17 L5.5 13 L8.5 20 L11 19 L8 12 L14 12 Z" fill={C.bone} stroke={C.void} strokeWidth={1.2} />
    </svg>
  )
}
