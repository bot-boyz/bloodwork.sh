import { measureText } from "@remotion/layout-utils"
import type { ReactNode } from "react"
import { C, SANS } from "../brand"

export type ReelItem = { readonly id: string; readonly label: string; readonly icon?: ReactNode }

// The hero's slot-machine reel (bloodwork-site's hero/Reel.tsx), driven by a position instead of a timer: `pos` counts
// steps without wrapping, fractional while it turns. The selected row sits in blood brackets at full size, its
// neighbours small and dimmed above and below, and the brackets ease to each row's width.
const NEAR = 0.76

const FAR = 0.45

const NEIGHBOUR_SCALE = 0.38

const mod = (value: number, size: number) => ((value % size) + size) % size

const offsetOf = (d: number) => (Math.abs(d) < 1 ? d * NEAR : Math.sign(d) * (NEAR + (Math.abs(d) - 1) * FAR))

const scaleOf = (d: number) => 1 - Math.min(1, Math.abs(d)) * (1 - NEIGHBOUR_SCALE)

const opacityOf = (d: number) => {
  const away = Math.abs(d)

  return away <= 1 ? 1 - away * 0.25 : Math.max(0, 0.75 * (1 - (away - 1) * 2))
}

export const Reel = ({ items, pos, fontSize }: { items: readonly ReelItem[]; pos: number; fontSize: number }) => {
  const size = items.length

  const widthOf = (i: number) => {
    const item = items[mod(i, size)]!
    const text = measureText({ text: item.label, fontFamily: SANS, fontSize, fontWeight: "500" }).width

    return text + (item.icon ? fontSize * 0.94 : 0) + fontSize * 0.08
  }

  const low = Math.floor(pos)
  const width = widthOf(low) + (widthOf(low + 1) - widthOf(low)) * (pos - low)
  const rows = Array.from({ length: 7 }, (_, i) => low - 3 + i)

  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", padding: "0 0.12em", lineHeight: 1.15 }}>
      <span style={{ fontWeight: 400, color: C.blood }}>[</span>
      <span style={{ position: "relative", display: "inline-block", width, height: "1.15em" }}>
        {rows.map((row) => {
          const d = row - pos
          const item = items[mod(row, size)]!

          return (
            <span
              key={row}
              style={{
                position: "absolute",
                top: 0,
                left: "50%",
                display: "inline-flex",
                alignItems: "baseline",
                whiteSpace: "nowrap",
                color: Math.abs(d) < 0.5 ? C.bone : C.ash,
                translate: `-50% ${offsetOf(d)}em`,
                scale: String(scaleOf(d)),
                opacity: opacityOf(d)
              }}
            >
              {item.icon}
              {item.label}
            </span>
          )
        })}
      </span>
      <span style={{ fontWeight: 400, color: C.blood }}>]</span>
    </span>
  )
}
