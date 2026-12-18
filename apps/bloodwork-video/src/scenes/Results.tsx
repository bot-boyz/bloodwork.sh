import { useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO } from "../brand"
import { QUOTE_ID, RESULTS } from "../data"
import { Agent, Chat, Tool } from "../ui/Chat"
import { Frame } from "../ui/Frame"
import { Step } from "../ui/Step"
import { Table } from "../ui/Table"
import { rise } from "../ui/motion"

const FLAG = { high: { mark: "▲", color: C.plasma }, normal: { mark: "·", color: C.ash } } as const

export const Results = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <Step
      number="06"
      title="Results, if shared"
      body="Powered by MCP events: results.ready is pushed to the agent, by events/poll or a webhook, and get_order is the fallback. get_results answers only if the patient said yes."
    >
      <Chat>
        <Tool at={0.4} server="event" name="results.ready" args={`{"quote_id":"${QUOTE_ID.slice(0, 10)}…"}`} />
        <Tool at={1.4} name="get_results" args={`{"quote_id":"${QUOTE_ID.slice(0, 10)}…"}`}>
          <div style={{ ...rise(frame, fps, 2.3) }}>
            <Frame title="results · sample" style={{ padding: "40px 28px 22px", marginTop: 10 }}>
              <Table
                headers={["marker", "result", "flag", "reference"]}
                align={["left", "right", "left", "left"]}
                rows={RESULTS.map((r) => ({
                  key: r.marker,
                  cells: [
                    r.marker,
                    <span key="v">
                      <span style={{ color: r.flag === "high" ? C.plasma : C.bone }}>{r.value}</span>{" "}
                      <span style={{ color: C.ash }}>{r.unit}</span>
                    </span>,
                    <span key="f" style={{ color: FLAG[r.flag].color }}>
                      {FLAG[r.flag].mark} {r.flag}
                    </span>,
                    <span key="r" style={{ color: C.ash }}>
                      {r.range}
                    </span>
                  ]
                }))}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginTop: 18,
                  fontFamily: MONO,
                  fontSize: 19
                }}
              >
                <span style={{ border: `1px solid ${C.vein}`, background: C.crypt, padding: "6px 12px" }}>
                  report.pdf <span style={{ color: C.ash }}>the lab’s PDF</span>
                </span>
                <span style={{ color: C.ash, alignSelf: "center" }}>Sample values, not a real patient.</span>
              </div>
            </Frame>
          </div>
        </Tool>
        <Agent at={5}>
          Your results are in. ApoB is flagged high against the lab’s range, and Lp(a) is in range. Worth taking to your
          doctor.
        </Agent>
      </Chat>
    </Step>
  )
}
