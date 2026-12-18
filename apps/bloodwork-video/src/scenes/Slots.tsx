import { useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { SITE, TIMES, ZIP } from "../data"
import { Agent, Chat, Tool, User } from "../ui/Chat"
import { Frame } from "../ui/Frame"
import { Step } from "../ui/Step"
import { rise } from "../ui/motion"

const PICK = 1

// find_slots' answer as the MCP App's slot picker draws it: each center with its distance and open times; the
// person's pick comes back to the chat as their message.
const Picker = ({ picked }: { picked: boolean }) => (
  <Frame title="pick a time" style={{ padding: "36px 30px 28px", marginTop: 30 }}>
    {[
      { name: SITE.name, distance: SITE.distance, times: TIMES },
      { name: SITE.name, distance: "3.4 mi", times: ["Tue 10:30 AM", "Wed 7:45 AM", "Wed 9:15 AM"] }
    ].map((site, s) => (
      <div
        key={site.distance}
        style={{ padding: s === 0 ? "0 0 22px" : "22px 0 0", borderTop: s === 0 ? "none" : `1px solid ${C.vein}` }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: SANS, fontSize: 26 }}>
          <span>{site.name}</span>
          <span style={{ fontFamily: MONO, fontSize: 21, color: C.ash }}>{site.distance}</span>
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
          {site.times.map((time, t) => {
            const on = picked && s === 0 && t === PICK

            return (
              <span
                key={time}
                style={{
                  padding: "8px 16px",
                  border: `1px solid ${on ? C.arterial : C.vein}`,
                  background: on ? C.arterial : C.crypt,
                  color: on ? C.void : C.bone,
                  fontFamily: MONO,
                  fontSize: 21
                }}
              >
                {time}
              </span>
            )
          })}
        </div>
      </div>
    ))}
  </Frame>
)

export const Slots = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <Step
      number="03"
      title="Pick a draw time"
      body="find_slots answers open draw times near a ZIP. In Claude and ChatGPT, an MCP App shows them on a map."
    >
      <Chat>
        <Tool at={0.6} name="find_slots" args={`{"zip":"${ZIP}","lab":"quest"}`}>
          <div style={rise(frame, fps, 1.5)}>
            <Picker picked={frame >= 3.6 * fps} />
          </div>
        </Tool>
        <User at={4}>Tuesday at {TIMES[PICK]?.replace("Tue ", "")}, please.</User>
        <Agent at={5.2}>Got it. I’ll put that time on the quote.</Agent>
      </Chat>
    </Step>
  )
}
