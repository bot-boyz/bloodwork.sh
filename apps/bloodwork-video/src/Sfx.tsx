import { Audio } from "@remotion/media"
import cameraLatch from "button-sounds/assets/camera-latch.mp3"
import mxMaster3 from "button-sounds/assets/mx-master-3.mp3"
import { Sequence, useVideoConfig } from "remotion"
import { CUES, startOf } from "./timeline"

// Button Sounds (Josh Comeau, MIT; github.com/joshwcomeau/button-sounds): recorded clicks, each file a sprite of
// press/release pairs after a second of silence. Each cue plays the first pair: the press at 1.0 s (200 ms), its
// release from 1.2 s (800 ms).
const FILES = { "mx-master-3": mxMaster3, "camera-latch": cameraLatch }

export const Sfx = () => {
  const { fps } = useVideoConfig()

  return (
    <>
      {Object.entries(CUES).map(([name, cue]) => (
        <Sequence key={name} name={`sfx: ${name}`} from={Math.round((startOf(cue.scene) + cue.at) * fps)} layout="none">
          <Audio src={FILES[cue.sound]} trimBefore={1 * fps} durationInFrames={1 * fps} volume={0.7} />
        </Sequence>
      ))}
    </>
  )
}
