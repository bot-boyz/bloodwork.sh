// The rack's vials at every width: as many as fit in the box Rack gives them, the reel's marker leftmost. Each step of
// the reel the leftmost drains and rides off the row's left edge as the next rides in from the right (Belt.tsx,
// row.ts). Shaking spills them where the browser sends motion without asking; a drag leans and, when fast, knocks
// them; a mouse over them lights and leans the blood, and only a fast sweep sloshes it. Everything is sized by the
// row's font size (10px, 16px in the two-column layout), so the vials scale with it.

import { Belt, type BeltProps, type BeltSpec } from "./Belt"
import { VIAL, vialBody, vialCount } from "./layout"

/**
 * At the larger type the row reaches under the copy's scrim, so the reel's marker sits in the second slot.
 *
 * Motion is listened for only where the browser sends it without asking: requestPermission() is never called, so iOS
 * Safari, which sends nothing until it's granted, never prompts, and the row answers touch drags there. (Its presence
 * can't tell iOS apart: Chrome 153 defines it too and grants without a prompt, and Android must still listen.)
 */
const ROW: BeltSpec = {
  fit: (width, height, fontSize) => {
    const scale = fontSize / (VIAL.cell / 0.6)

    const count = vialCount(width, scale)

    return {
      count,
      focus: scale > 1 && count > 1 ? 1 : 0,
      fontSize,
      body: vialBody(height, scale),
      padTop: VIAL.padTop * scale
    }
  },
  vesselWidth: VIAL.width,
  padTop: VIAL.padTop / (VIAL.cell / 0.6),
  labelMax: VIAL.labelMax,
  serverBody: 14,
  listen: (row, engine) => {
    const onMotion = (e: DeviceMotionEvent) => engine.handleMotion(e, performance.now())

    if (typeof DeviceMotionEvent !== "undefined" && !engine.reduced) window.addEventListener("devicemotion", onMotion)

    const onDown = (e: PointerEvent) => engine.drag(e.clientX, e.timeStamp)

    const onMove = (e: PointerEvent) => {
      if (e.buttons !== 0 || e.pointerType === "touch") return engine.drag(e.clientX, e.timeStamp)
      const box = row.getBoundingClientRect()
      engine.hover(e.clientX - box.left, e.clientY - box.top, e.timeStamp)
    }

    const onUp = (e: PointerEvent) => engine.drag(undefined, e.timeStamp)
    const onLeave = (e: PointerEvent) => engine.hover(undefined, 0, e.timeStamp)
    row.addEventListener("pointerdown", onDown)
    row.addEventListener("pointermove", onMove)
    row.addEventListener("pointerup", onUp)
    row.addEventListener("pointercancel", onUp)
    row.addEventListener("pointerleave", onLeave)

    return () => {
      window.removeEventListener("devicemotion", onMotion)
      row.removeEventListener("pointerdown", onDown)
      row.removeEventListener("pointermove", onMove)
      row.removeEventListener("pointerup", onUp)
      row.removeEventListener("pointercancel", onUp)
      row.removeEventListener("pointerleave", onLeave)
    }
  }
}

export const VialRow = (props: BeltProps) => (
  <Belt
    {...props}
    spec={ROW}
    attrs={{ "data-vial-row": "", "data-spill": "false" }}
    className="relative h-full w-full touch-pan-y select-none overflow-hidden font-mono text-[10px] leading-[1.2] lg:text-[16px]"
  />
)
