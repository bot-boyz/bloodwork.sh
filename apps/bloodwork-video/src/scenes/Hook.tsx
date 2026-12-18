import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion"
import { AGENTS, MARKERS } from "../../../bloodwork-site/src/content.ts"
import { C, SANS } from "../brand"
import { AgentLogo } from "../ui/AgentLogo"
import { Reel, type ReelItem } from "../ui/Reel"
import { Wordmark } from "../ui/Wordmark"
import { rise } from "../ui/motion"

const AGENT_ITEMS: readonly ReelItem[] = AGENTS.map((agent) => ({
  id: agent.id,
  label: agent.name,
  icon: <AgentLogo agent={agent.id} />
}))

const MARKER_ITEMS: readonly ReelItem[] = MARKERS.map((marker) => ({ id: marker.id, label: marker.name }))

const SPIN = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.2, 0.8, 0.2, 1) } as const

// The homepage's hero: "hey [agent], let’s test my [marker]." with both reels turning through the site's own lists and
// landing on Claude and ApoB, then the subhead.
export const Hook = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const fontSize = 128

  return (
    <AbsoluteFill style={{ background: C.void, fontFamily: SANS, color: C.bone }}>
      <div style={{ position: "absolute", left: 160, top: 90, ...rise(frame, fps, 0) }}>
        <Wordmark height={44} />
      </div>
      <div style={{ position: "absolute", left: 160, top: 230 }}>
        <h1
          style={{
            margin: 0,
            fontWeight: 500,
            fontSize,
            lineHeight: 1.5,
            letterSpacing: "-0.02em",
            ...rise(frame, fps, 0.2)
          }}
        >
          hey{" "}
          <Reel
            items={AGENT_ITEMS}
            pos={interpolate(frame, [0.9 * fps, 3.4 * fps], [0, AGENTS.length], SPIN)}
            fontSize={fontSize}
          />
          ,<br />
          let’s test my
          <br />
          <Reel
            items={MARKER_ITEMS}
            pos={interpolate(frame, [1.4 * fps, 4 * fps], [MARKERS.length / 2, MARKERS.length], SPIN)}
            fontSize={fontSize}
          />
          .
        </h1>
        <p
          style={{
            margin: "40px 0 0",
            maxWidth: 1100,
            fontSize: 40,
            lineHeight: 1.4,
            color: C.ash,
            ...rise(frame, fps, 4.3)
          }}
        >
          An MCP server I built so an agent can order, book and pay for a Quest or Labcorp blood test.
        </p>
      </div>
    </AbsoluteFill>
  )
}
