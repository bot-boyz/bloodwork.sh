import { useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO } from "../brand"
import { DiagramScene } from "../ui/Diagram"
import { progress, rise } from "../ui/motion"

// The order workflow as apps/bloodwork's orderWorkflowLive.ts runs it, one per quote on Effect Cluster's Durable
// Object pool: its activities and its waits on deferreds that Junction's webhooks signal (webhooks.ts), the status
// each step leaves (ordering.ts ORDER_STATUSES), the two compensations, and the branches outside it: cancel_order
// (ordering.ts), and lab-side endings, which raise an incident (webhooks.ts).
const STEPS = [
  { name: "payment", kind: "step", status: "paid", undo: "refund" },
  { name: "createJunctionOrder", kind: "step", status: "ordered", undo: "cancel the lab order" },
  { name: "requisition", kind: "wait", status: "", undo: "" },
  { name: "bookSlot", kind: "step", status: "booked", undo: "" },
  { name: "emailRequisition", kind: "step", status: "", undo: "" },
  { name: "drawn", kind: "wait", status: "drawn", undo: "" },
  { name: "results", kind: "wait", status: "resulted", undo: "" },
  { name: "emailResults", kind: "step", status: "", undo: "" }
] as const

const W = 196

const GAP = 22

const LEFT = 120

const TOP = 320

const at = (i: number) => 0.8 + i * 0.75

export const Workflow = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <DiagramScene kicker="the order" title="Each order is a durable workflow">
      <p
        style={{
          position: "absolute",
          left: LEFT,
          top: 200,
          margin: 0,
          width: 1500,
          fontSize: 26,
          lineHeight: 1.4,
          color: C.ash,
          ...rise(frame, fps, 0.4)
        }}
      >
        One per quote, on Effect Cluster’s Durable Objects. Each run journals its steps, so a restart resumes at the
        next one. Waits end when Junction’s webhooks signal them.
      </p>
      <div
        style={{
          position: "absolute",
          left: LEFT,
          top: TOP + 28 + 38,
          width: (W + GAP) * STEPS.length - GAP,
          borderTop: `1px dashed ${C.ash}`,
          opacity: 0.55 * progress(frame, fps, 0.6, 2)
        }}
      />
      <div style={{ position: "absolute", left: LEFT, top: TOP, display: "flex", gap: GAP }}>
        {STEPS.map((step, i) => {
          const lit = progress(frame, fps, at(i), 0.3) > 0.5
          const wait = step.kind === "wait"

          return (
            <div key={step.name} style={{ width: W, ...rise(frame, fps, at(i) - 0.3) }}>
              <div style={{ height: 28, fontFamily: MONO, fontSize: 16, color: C.plasma }}>{step.status}</div>
              <div
                style={{
                  height: 76,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  textAlign: "center",
                  border: `1px ${wait ? "dashed" : "solid"} ${lit ? C.arterial : C.vein}`,
                  background: wait ? C.void : lit ? C.oxblood : C.crypt,
                  fontFamily: MONO,
                  fontSize: 15,
                  color: lit ? C.bone : C.ash
                }}
              >
                {wait ? <span style={{ fontSize: 14, color: C.arterial }}>wait for webhook</span> : null}
                {step.name}
              </div>
              {step.undo ? (
                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 10,
                    borderTop: `1px dashed ${C.arterial}`,
                    fontSize: 18,
                    lineHeight: 1.35,
                    ...rise(frame, fps, 7.2)
                  }}
                >
                  <span style={{ fontFamily: MONO, fontSize: 14, color: C.arterial }}>compensation</span>
                  <br />
                  {step.undo}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: LEFT,
          top: 540,
          width: W * 8 + GAP * 7,
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 40
        }}
      >
        {[
          {
            title: "failed",
            body: "A step fails for good: the compensations run backwards, cancelling the lab order and refunding the payment.",
            at: 7.2
          },
          {
            title: "cancelled",
            body: "cancel_order cancels the lab order and its appointment, and sends the payment back.",
            at: 8.2
          },
          {
            title: "incident",
            body: "Junction cancels, can’t process the sample, or offers a redraw: staff get an incident, nothing automatic.",
            at: 9.2
          }
        ].map((side) => (
          <div
            key={side.title}
            style={{ borderTop: `1px solid ${C.vein}`, paddingTop: 16, ...rise(frame, fps, side.at) }}
          >
            <p style={{ margin: 0, fontFamily: MONO, fontSize: 19, color: C.arterial }}>{side.title}</p>
            <p style={{ margin: "10px 0 0", fontSize: 23, lineHeight: 1.4 }}>{side.body}</p>
          </div>
        ))}
      </div>
    </DiagramScene>
  )
}
