// Motion in frames, driven by the current frame (Remotion renders frame by frame, so CSS transitions don't run).
import { Easing, interpolate } from "remotion"

const OUT = Easing.bezier(0.16, 1, 0.3, 1)

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const

/** 0 → 1 over `seconds`, starting `at` seconds in. */
export const progress = (frame: number, fps: number, at: number, seconds = 0.5) =>
  interpolate(frame, [at * fps, (at + seconds) * fps], [0, 1], { ...CLAMP, easing: OUT })

/** Fade and lift in at `at` seconds: the one entrance everything on screen uses. */
export const rise = (frame: number, fps: number, at: number) => {
  const p = progress(frame, fps, at)

  return { opacity: p, translate: `0px ${(1 - p) * 16}px` }
}

/** The part of `text` typed by `frame`, at `cps` characters a second from `at` seconds in. */
export const typed = (text: string, frame: number, fps: number, at: number, cps = 40) =>
  text.slice(0, Math.max(0, Math.floor(((frame - at * fps) / fps) * cps)))
