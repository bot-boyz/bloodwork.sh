import type { ReactNode } from "react"
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { Centred } from "./keepOut"
import { rise } from "./motion"

// A step of the flow, laid out as the homepage's How it works rows: the step's number, title and line on the left,
// the product on the right. "Sample order" marks the made-up patient, center and times (data.ts).
export const Step = ({
  number,
  title,
  body,
  sample = true,
  children
}: {
  number: string
  title: string
  body: ReactNode
  sample?: boolean
  children: ReactNode
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <AbsoluteFill style={{ background: C.void, fontFamily: SANS, color: C.bone }}>
      <Centred style={{ left: 120, width: 560 }}>
        <div style={rise(frame, fps, 0.1)}>
          <p style={{ margin: 0, fontFamily: MONO, fontSize: 26, color: C.arterial }}>{number}</p>
          <h2 style={{ margin: "18px 0 0", fontWeight: 500, fontSize: 60, lineHeight: 1.1, letterSpacing: "-0.01em" }}>
            {title}
          </h2>
          <p style={{ margin: "24px 0 0", fontSize: 30, lineHeight: 1.45, color: C.ash }}>{body}</p>
        </div>
      </Centred>
      <div style={{ position: "absolute", left: 760, right: 120, top: 100, bottom: 100, display: "flex" }}>
        <div style={{ alignSelf: "center", width: "100%" }}>{children}</div>
      </div>
      {sample ? (
        <p
          style={{
            position: "absolute",
            right: 120,
            bottom: 40,
            margin: 0,
            fontFamily: MONO,
            fontSize: 18,
            color: C.ash,
            opacity: 0.7
          }}
        >
          sample order · sandbox.bloodwork.sh
        </p>
      ) : null}
    </AbsoluteFill>
  )
}
