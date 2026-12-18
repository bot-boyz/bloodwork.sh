// Browser-side plumbing the two views share: starting the WebGPU renderer (or learning there isn't one), a frame loop
// that sleeps while the rack is off screen or the tab is hidden, and media queries read without a hydration mismatch.

import { useSyncExternalStore } from "react"
import type { Renderer } from "./gpu"

// Resolves once the page has loaded and the main thread has a quiet moment (2 s at most after the load).
const settled = () =>
  new Promise<void>((resolve) => {
    const idle = () =>
      "requestIdleCallback" in window
        ? requestIdleCallback(() => resolve(), { timeout: 2000 })
        : setTimeout(resolve, 200)

    if (document.readyState === "complete") idle()
    else window.addEventListener("load", idle, { once: true })
  })

// The renderer, or undefined where there's no WebGPU (no navigator.gpu, no adapter, or the device fails to start).
// It waits for the page to settle, so its chunk and its shaders stay out of the page's load; the still frame shows
// until then. Many browsers have navigator.gpu but no adapter (headless, blocklisted GPUs); they skip the renderer's
// chunk.
const tryRenderer = async (canvas: HTMLCanvasElement): Promise<Renderer | undefined> => {
  if (!("gpu" in navigator) || !navigator.gpu) return undefined

  try {
    await settled()

    if (!(await navigator.gpu.requestAdapter())) return undefined
    const [{ startRenderer }] = await Promise.all([import("./gpu"), document.fonts.load('16px "IBM Plex Mono"')])

    return await startRenderer(canvas)
  } catch (error) {
    console.warn("rack: WebGPU unavailable, showing the still frame", error)

    return undefined
  }
}

// Starts the renderer for `canvas` and calls onChange with it, or with undefined where there isn't one and again if
// its device is lost. Returns stop(), which disposes it.
export const watchRenderer = (
  canvas: HTMLCanvasElement,
  onChange: (renderer: Renderer | undefined) => void
): (() => void) => {
  let stopped = false
  let renderer: Renderer | undefined

  void tryRenderer(canvas).then((r) => {
    if (stopped) return r?.dispose()
    renderer = r
    onChange(r)
    void r?.lost.then(() => {
      if (stopped) return
      r.dispose()
      renderer = undefined
      onChange(undefined)
    })
  })

  return () => {
    stopped = true
    renderer?.dispose()
  }
}

// Calls tick(now, dt) once per animation frame while `el` is on screen and the tab is visible; dt is the seconds since
// the last frame, at most 0.05. Returns stop().
export const runLoop = (el: Element, tick: (now: number, dt: number) => void): (() => void) => {
  let raf = 0
  let onScreen = true
  let last = 0

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = last === 0 ? 1 / 60 : Math.min(0.05, (now - last) / 1000)
    last = now
    tick(now, dt)
  }

  const update = () => {
    const run = onScreen && document.visibilityState === "visible"

    if (run && raf === 0) raf = requestAnimationFrame(frame)

    if (!run && raf !== 0) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  }

  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting)
    update()
  })

  observer.observe(el)
  document.addEventListener("visibilitychange", update)
  update()

  return () => {
    observer.disconnect()
    document.removeEventListener("visibilitychange", update)
    cancelAnimationFrame(raf)
    raf = 0
  }
}

// A media query's match; `server` on the server and in the first client render, so hydration matches.
export const useMedia = (query: string, server: boolean): boolean =>
  useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query)
      list.addEventListener("change", onChange)

      return () => list.removeEventListener("change", onChange)
    },
    () => matchMedia(query).matches,
    () => server
  )
