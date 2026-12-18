import { useCurrentFrame, useVideoConfig } from "remotion"
import { SETUP_PROMPT } from "../../../bloodwork-site/src/content.ts"
import { C, MONO } from "../brand"
import { Cursor } from "./Cursor"
import { Frame } from "./Frame"

// The site's setup prompt (bloodwork-site's hero/SetupPrompt.tsx): the one-line prompt and its Copy prompt button,
// captioned "Give this to your agent". With `click`, a pointer comes to the button and presses it at `click.at`
// seconds, and the button reads Copied.
export const SetupPrompt = ({ size, click }: { size: number; click?: { start: number; at: number } }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const done = click !== undefined && frame >= click.at * fps

  return (
    <Frame
      title="give this to your agent"
      surface={C.crypt}
      style={{ padding: `${size * 1.6}px ${size * 1.3}px ${size * 1.3}px` }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: size }}>
        <span style={{ fontFamily: MONO, fontSize: size, color: C.bone, whiteSpace: "nowrap" }}>{SETUP_PROMPT}</span>
        <span
          style={{
            position: "relative",
            flexShrink: 0,
            minWidth: size * 8,
            height: size * 2.3,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 4,
            background: done ? C.bone : C.arterial,
            color: C.void,
            fontFamily: MONO,
            fontWeight: 500,
            fontSize: size * 0.9
          }}
        >
          {done ? "Copied" : "Copy prompt"}
          {click ? (
            <Cursor from={[-260, 220]} to={[size * 5, size * 1.4]} start={click.start} click={click.at} />
          ) : null}
        </span>
      </div>
    </Frame>
  )
}
