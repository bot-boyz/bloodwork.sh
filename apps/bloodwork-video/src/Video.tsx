import { Audio } from "@remotion/media"
import { AbsoluteFill, Series, staticFile, useVideoConfig } from "remotion"
import { Sfx } from "./Sfx"
import { C } from "./brand"
import { Fonts } from "./fonts"
import { Architecture } from "./scenes/Architecture"
import { Close } from "./scenes/Close"
import { Connect } from "./scenes/Connect"
import { Consent } from "./scenes/Consent"
import { MonetizationCode } from "./scenes/Cuts"
import { Hook } from "./scenes/Hook"
import { Pay } from "./scenes/Pay"
import { Results } from "./scenes/Results"
import { Search } from "./scenes/Search"
import { SharedQuote } from "./scenes/SharedQuote"
import { Slots } from "./scenes/Slots"
import { Workflow } from "./scenes/Workflow"
import { type SceneId, SCENES, VOICEOVER } from "./timeline"

const SCENE: Record<SceneId, () => React.JSX.Element> = {
  hook: Hook,
  connect: Connect,
  architecture: Architecture,
  search: Search,
  slots: Slots,
  consent: Consent,
  sharedQuote: SharedQuote,
  pay: Pay,
  monetization: MonetizationCode,
  workflow: Workflow,
  results: Results,
  close: Close
}

// The whole video: the agent's conversation with cut-aways to the code and diagrams, back to back at timeline.ts' lengths, the UI sounds, and the recorded voice-over once
// timeline.ts names its file.
export const Video = () => {
  const { fps } = useVideoConfig()

  return (
    <AbsoluteFill style={{ background: C.void }}>
      <Fonts>
        <Series>
          {SCENES.map(({ id, seconds }) => {
            const Scene = SCENE[id]

            return (
              <Series.Sequence key={id} name={id} durationInFrames={Math.round(seconds * fps)}>
                <Scene />
              </Series.Sequence>
            )
          })}
        </Series>
        <Sfx />
        {VOICEOVER ? <Audio src={staticFile(VOICEOVER)} /> : null}
      </Fonts>
    </AbsoluteFill>
  )
}
