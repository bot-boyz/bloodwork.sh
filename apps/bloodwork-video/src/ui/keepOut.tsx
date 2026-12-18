import type { CSSProperties, ReactNode } from "react"
import { HEIGHT } from "../timeline"

/**
 * The bottom-left corner a circular talking head is overlaid on in post, from Connect to the end: nothing but the
 * background is drawn left of `right` and below `top` (frame pixels) in any scene after Hook.
 */
export const KEEP_OUT = { right: 380, top: 700 } as const

/** How far `rise` lifts an entrance from, so content still rising stays out of the corner too. */
const RISE = 16

/**
 * A column that centres its children vertically in the frame, unless that would reach into the keep-out corner: then
 * they sit just above it.
 */
export const Centred = ({ style, children }: { style?: CSSProperties; children: ReactNode }) => (
  <div style={{ position: "absolute", top: 0, bottom: 0, display: "flex", flexDirection: "column", ...style }}>
    <div style={{ flex: 1 }} />
    {children}
    <div style={{ flex: 1, minHeight: HEIGHT - KEEP_OUT.top + RISE }} />
  </div>
)
