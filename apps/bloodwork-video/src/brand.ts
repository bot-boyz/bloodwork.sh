// bloodwork.sh's palette and type, as the site has them (apps/bloodwork-site/src/theme.css and globals.css' rules):
// dark only, `blood` only for shapes and text 24px and larger (smaller red text is `arterial`), primary buttons `void`
// on `arterial`, edges 1px `vein` hairlines, no glows, gradient text or shadows. Plex comes from the site's own split
// faces (faces.css, with their unicode ranges); fonts.tsx holds the render until they've loaded.
import "../../bloodwork-site/src/fonts/faces.css"

export const C = {
  void: "#0a0606",
  crypt: "#140e0e",
  vein: "#2d2424",
  ash: "#998f90",
  bone: "#eee7dd",
  oxblood: "#370408",
  clot: "#760714",
  blood: "#df202e",
  arterial: "#ff4549",
  plasma: "#e5cf94"
} as const

export const SANS = '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif'

export const MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace'

/** Every weight and range the video draws, so fonts.tsx can load them before the first frame. */
export const FACES = [
  `400 32px ${SANS}`,
  `500 32px ${SANS}`,
  `600 32px ${SANS}`,
  `400 32px ${MONO}`,
  `500 32px ${MONO}`
]

/** A sample with every script range the copy uses (Basic, Latin-1, the arrows and checks), so each subset loads. */
export const FACE_SAMPLE = "Aa1$·×–’“…é€→✓●▲┌"
