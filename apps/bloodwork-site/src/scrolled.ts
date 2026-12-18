import { useEffect } from "react"
import { track } from "./analytics"

/**
 * Sends `scrolled` once per page load, when the visitor has scrolled a full viewport down. Pirsch counts any event as
 * an interaction, so a visit that reads past the first screen is no longer a bounce. The homepage and the catalog
 * pages use it.
 */
export const useScrolled = () =>
  useEffect(() => {
    let sent = false

    const onScroll = () => {
      if (sent || window.scrollY < window.innerHeight) return
      sent = true
      window.removeEventListener("scroll", onScroll)
      track("scrolled", { path: location.pathname })
    }

    window.addEventListener("scroll", onScroll, { passive: true })

    return () => window.removeEventListener("scroll", onScroll)
  }, [])
