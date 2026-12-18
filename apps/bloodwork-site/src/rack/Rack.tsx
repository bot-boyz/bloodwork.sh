// The specimen rack, decorative (the reels carry the meaning): a row of vials (VialRow.tsx) moving like a conveyor belt
// with the marker reel. Below lg it fills the band App.tsx gives it under the setup prompt. From lg it's the right
// column and half as far again into the copy's, from the top of "hey" (0.382em below the headline's line top: Plex Sans
// Medium's "h" in a 1.5 line), 8em of the headline tall, at the larger type; a scrim fades its left third into the page,
// so vials under the copy fade out (the copy sits above it). `data-renderer` says whether the vials are the WebGPU glyph
// pass or the still frame (no WebGPU, or reduced motion).

import { useCallback, useState } from "react"
import { useSelection } from "../selection"
import { VialRow } from "./VialRow"
import { useMedia } from "./runtime"

export const Rack = () => {
  const { marker } = useSelection()
  const reduced = useMedia("(prefers-reduced-motion: reduce)", false)
  const [mounted, setMounted] = useState(false)
  const [renderer, setRenderer] = useState<"webgpu" | "still">("still")

  const ready = useCallback((el: HTMLElement | null) => {
    if (el) setMounted(true)
  }, [])

  return (
    <figure
      ref={ready}
      aria-hidden="true"
      data-rack
      data-renderer={renderer}
      className="absolute inset-0 z-0 m-0 lg:top-[calc(var(--headline)*0.382)] lg:bottom-auto lg:-left-1/2 lg:h-[calc(var(--headline)*8)]"
    >
      <VialRow selected={marker} active={mounted} reduced={reduced} onRenderer={setRenderer} />
      <div
        data-scrim
        className="pointer-events-none absolute inset-y-0 left-0 z-20 hidden w-1/3 bg-linear-to-r from-void to-void/0 lg:block"
      />
    </figure>
  )
}
