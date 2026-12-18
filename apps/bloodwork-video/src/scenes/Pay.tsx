import { useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { money, QUEST, QUOTE_ID } from "../data"
import { CUES } from "../timeline"
import { Agent, Chat, Field, Tool } from "../ui/Chat"
import { Frame } from "../ui/Frame"
import { Step } from "../ui/Step"
import { rise } from "../ui/motion"

const SHORT_ID = `${QUOTE_ID.slice(0, 10)}…`

// The ways an order is paid (bloodwork-site's sections/Pay.tsx, and `order`'s description in apps/bloodwork's mcp.ts).
const RAILS = [
  { title: "x402", body: "USDC on Base, from the agent’s wallet" },
  { title: "MPP", body: "USD stablecoin on Tempo, from the agent’s wallet" },
  { title: "card", body: "Stripe Checkout, on the quote’s page" }
]

export const Pay = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const paid = CUES.paid.at

  return (
    <Step
      number="05"
      title="Pay"
      body="The agent pays from its own wallet over MPP or x402, 3% under the card price. Or the patient pays by card on Stripe Checkout."
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 50 }}>
        <Chat>
          <Tool at={0.5} name="order" args={`{"quote_id":"${SHORT_ID}"}`}>
            <Field name="error">
              <span style={{ color: C.plasma }}>-32042 payment required</span>
            </Field>
            <Field name="mpp.challenges">tempo</Field>
            <Field name="x402.accepts">USDC on Base</Field>
          </Tool>
          <Tool at={paid - 0.9} name="order" args={`{"quote_id":"${SHORT_ID}"} + _meta["org.paymentauth/credential"]`}>
            <Field name="status">
              <span style={{ color: C.arterial }}>paid</span>
            </Field>
            <Field name="order.payment">
              mpp · {money(QUEST.walletCents)} · receipt in _meta["org.paymentauth/receipt"]
            </Field>
          </Tool>
          <Agent at={paid + 0.6}>
            Paid {money(QUEST.walletCents)} from my wallet. bloodwork.sh is booking your draw.
          </Agent>
        </Chat>
        <div style={{ display: "flex", gap: 30, ...rise(frame, fps, paid + 1.2) }}>
          {RAILS.map((rail) => (
            <Frame key={rail.title} title={rail.title} style={{ flex: 1, padding: "34px 24px 24px" }}>
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 23, lineHeight: 1.4 }}>{rail.body}</p>
            </Frame>
          ))}
        </div>
        <p
          style={{ margin: "-20px 0 0", fontFamily: MONO, fontSize: 19, color: C.ash, ...rise(frame, fps, paid + 1.4) }}
        >
          card {money(QUEST.cardCents)} · wallet {money(QUEST.walletCents)}
        </p>
      </div>
    </Step>
  )
}
