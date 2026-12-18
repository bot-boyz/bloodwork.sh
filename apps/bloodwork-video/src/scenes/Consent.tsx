import type { ReactNode } from "react"
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { PATIENT, QUOTE_ID } from "../data"
import { CUES } from "../timeline"
import { Check } from "../ui/Check"
import { Cursor } from "../ui/Cursor"
import { Frame } from "../ui/Frame"
import { Step } from "../ui/Step"
import { progress, rise } from "../ui/motion"

const PAGE_AT = 3

// The consent form's boxes, in the quote page's words (bloodwork-site's quote/QuotePage.tsx), each ticked in turn.
const CHECKS = [
  "I sign Junction’s HIPAA authorization, so Junction, our lab partner, can release my lab order and results to bloodwork.sh to send to me.",
  "I agree to the telehealth consent of Junction and its physician network, Openloop Healthcare Partners: an independent physician reviews and signs my lab order.",
  "I agree to the bloodwork.sh terms of use.",
  "Let my agent see my results."
]

const Button = ({ children, done }: { children: ReactNode; done?: boolean }) => (
  <span
    style={{
      position: "relative",
      display: "inline-flex",
      alignItems: "center",
      height: 60,
      padding: "0 28px",
      borderRadius: 4,
      background: done ? C.crypt : C.arterial,
      border: done ? `1px solid ${C.vein}` : "none",
      color: done ? C.ash : C.void,
      fontFamily: MONO,
      fontWeight: 500,
      fontSize: 24
    }}
  >
    {children}
  </span>
)

// The consent email (apps/bloodwork's email.ts sendConsentEmail), then the page its link opens.
const Email = () => (
  <Frame surface={C.void} style={{ padding: "40px 44px" }}>
    <div style={{ fontFamily: MONO, fontSize: 22, display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ width: 12, height: 12, background: C.arterial, display: "inline-block" }} /> bloodwork.sh
      <span style={{ marginLeft: "auto", color: C.ash, fontSize: 19 }}>to {PATIENT.email}</span>
    </div>
    <h3 style={{ margin: "30px 0 0", fontFamily: SANS, fontWeight: 600, fontSize: 40, lineHeight: 1.2 }}>
      {PATIENT.first}, your agent set up a blood test for you.
    </h3>
    <p style={{ margin: "18px 0 30px", fontFamily: SANS, fontSize: 26, lineHeight: 1.45 }}>
      It’s a blood test at Quest Diagnostics. Nothing is ordered or charged until you open the link, pick a time at a
      lab near you and give consent.
    </p>
    <Button>
      Review and consent →
      <Cursor from={[420, 160]} to={[160, 34]} start={1} click={2.4} />
    </Button>
  </Frame>
)

const Page = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const given = frame >= CUES.consent.at * fps

  return (
    <div style={{ border: `1px solid ${C.vein}`, background: C.void }}>
      <div
        style={{
          padding: "12px 20px",
          borderBottom: `1px solid ${C.vein}`,
          fontFamily: MONO,
          fontSize: 19,
          color: C.ash
        }}
      >
        bloodwork.sh/q/{QUOTE_ID.slice(0, 14)}…
      </div>
      <div style={{ padding: "28px 36px 34px", fontFamily: SANS }}>
        <div style={{ fontSize: 32, fontWeight: 500 }}>Consent</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 20 }}>
          {CHECKS.map((text, i) => {
            const on = frame >= (PAGE_AT + 0.8 + i * 0.45) * fps

            return (
              <div key={text} style={{ display: "flex", gap: 16, fontSize: 22, lineHeight: 1.4 }}>
                <span
                  style={{
                    flexShrink: 0,
                    width: 26,
                    height: 26,
                    marginTop: 2,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: `1px solid ${on ? C.arterial : C.ash}`,
                    background: on ? C.arterial : "transparent"
                  }}
                >
                  {on ? <Check size={20} color={C.void} /> : null}
                </span>
                <span>
                  {text}
                  {i === 3 ? <span style={{ color: C.ash }}> We email you when they’re ready either way.</span> : null}
                </span>
              </div>
            )
          })}
        </div>
        <div style={{ marginTop: 26, minHeight: 60 }}>
          {given ? (
            <div style={rise(frame, fps, CUES.consent.at + 0.1)}>
              <p style={{ margin: 0, fontSize: 24, color: C.arterial }}>You gave consent on Dec 4, 2026, 9:12 AM.</p>
              <p style={{ margin: "6px 0 0", fontSize: 22 }}>
                Your agent can see your results. We email you when they’re ready either way.
              </p>
            </div>
          ) : (
            <Button>
              Give consent
              <Cursor from={[520, 140]} to={[120, 32]} start={PAGE_AT + 2.6} click={CUES.consent.at} />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export const Consent = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const swap = progress(frame, fps, PAGE_AT, 0.4)

  return (
    <Step
      number="04"
      title="Consent by email"
      body="quote emails the patient a link. Only they can consent, and they choose whether their agent may read results."
    >
      <div style={{ position: "relative", height: 820 }}>
        <AbsoluteFill style={{ justifyContent: "center", opacity: (1 - swap) * rise(frame, fps, 0.3).opacity }}>
          <Email />
        </AbsoluteFill>
        <AbsoluteFill style={{ justifyContent: "center", opacity: swap, translate: `0px ${(1 - swap) * 16}px` }}>
          <Page />
        </AbsoluteFill>
      </div>
    </Step>
  )
}
