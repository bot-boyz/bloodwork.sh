// Every time in the video, in seconds: each scene's length (the scenes play back to back, in this order) and the
// moments inside a scene that sound or picture have to meet. VO.md's line times come from here. To retime to the
// recorded voice-over, change `seconds` (and a cue's `at`, measured from its scene's start); the scenes' own beats
// are written to fit the lengths below, and a much shorter scene can cut its last beat off.

export const FPS = 30

export const WIDTH = 1920

export const HEIGHT = 1080

export const SCENES = [
  { id: "hook", seconds: 9 },
  { id: "connect", seconds: 7 },
  { id: "architecture", seconds: 11 },
  { id: "search", seconds: 7 },
  { id: "slots", seconds: 7 },
  { id: "consent", seconds: 8 },
  { id: "sharedQuote", seconds: 10 },
  { id: "pay", seconds: 8 },
  { id: "monetization", seconds: 10 },
  { id: "workflow", seconds: 12 },
  { id: "results", seconds: 8 },
  { id: "close", seconds: 7 }
] as const

export type SceneId = (typeof SCENES)[number]["id"]

/** Where each scene starts, in seconds. */
export const startOf = (id: SceneId) => {
  let at = 0

  for (const scene of SCENES) {
    if (scene.id === id) return at
    at += scene.seconds
  }

  return at
}

export const TOTAL_SECONDS = SCENES.reduce((sum, scene) => sum + scene.seconds, 0)

// The three UI sounds (Button Sounds by Josh Comeau, MIT; Sfx.tsx plays them) and the frames that show what makes
// them: the setup prompt's copy click, the consent click, and the payment landing.
export const CUES = {
  copy: { scene: "connect", at: 1.6, sound: "mx-master-3" },
  consent: { scene: "consent", at: 6.2, sound: "mx-master-3" },
  paid: { scene: "pay", at: 5.4, sound: "camera-latch" }
} as const satisfies Record<string, { scene: SceneId; at: number; sound: string }>

/**
 * The recorded voice-over: drop the file in apps/bloodwork-video/public/ and name it here (e.g. "voiceover.wav"); it
 * plays from the first frame. null renders without it.
 */
export const VOICEOVER: string | null = null
