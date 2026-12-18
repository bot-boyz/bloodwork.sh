import { type ReactNode, useEffect, useState } from "react"
import { useDelayRender } from "remotion"
import { FACE_SAMPLE, FACES } from "./brand"

// Holds the render until every Plex face and range the video draws has loaded, and only then mounts the video, so
// text measured for layout (the hero's reels) is measured in Plex.
export const Fonts = ({ children }: { children: ReactNode }) => {
  const { delayRender, continueRender, cancelRender } = useDelayRender()
  const [handle] = useState(() => delayRender("Loading IBM Plex"))
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false

    Promise.all(FACES.map((face) => document.fonts.load(face, FACE_SAMPLE)))
      .then(() => {
        if (cancelled) return
        setReady(true)
        continueRender(handle)
      })
      .catch(cancelRender)

    return () => {
      cancelled = true
    }
  }, [handle, continueRender, cancelRender])

  return ready ? children : null
}
