import { useCurrentFrame, useVideoConfig } from "remotion"
import { C } from "../brand"
import { type Box, DiagramScene, Mono, Node, type Wire, Wires } from "../ui/Diagram"
import { rise } from "../ui/motion"

// What apps/bloodwork deploys and talks to, from its alchemy.run.ts and bindings.ts: one Worker serving the site on
// bloodwork.sh and the MCP server on mcp.bloodwork.sh, its bindings (D1, the shared feedback D1, R2 maps, Email
// Sending), its two crons, and the OrdersPool Worker (Effect Cluster on Durable Objects) it reaches over the
// ORDERS_POOL service binding; then the outside: the agent and the browser, Junction, Stripe and the two rails.

const AGENT: Box = { x: 90, y: 300, w: 270, h: 150 }

const BROWSER: Box = { x: 90, y: 600, w: 270, h: 150 }

const WORKER: Box = { x: 450, y: 230, w: 700, h: 750 }

const MCP: Box = { x: 490, y: 290, w: 620, h: 150 }

const SITE: Box = { x: 490, y: 480, w: 620, h: 150 }

const POOL: Box = { x: 1290, y: 810, w: 310, h: 170 }

const MPP: Box = { x: 1610, y: 230, w: 250, h: 100 }

const X402: Box = { x: 1610, y: 370, w: 250, h: 120 }

const JUNCTION: Box = { x: 1610, y: 530, w: 250, h: 150 }

const STRIPE: Box = { x: 1610, y: 720, w: 250, h: 100 }

const right = (b: Box, dy = b.h / 2) => [b.x + b.w, b.y + dy] as const

const left = (b: Box, dy = b.h / 2) => [b.x, b.y + dy] as const

const WIRES: readonly Wire[] = [
  { from: right(AGENT), to: left(MCP), at: 1.4, label: "MCP" },
  { from: right(BROWSER), to: left(SITE, 110), at: 1.8, label: "HTTPS" },
  { from: right(MCP, 40), to: left(MPP, 50), at: 3.4, label: "MPP", labelAt: 0.7 },
  { from: right(MCP, 110), to: left(X402, 60), at: 3.8, label: "x402", labelAt: 0.7 },
  { from: right(SITE, 50), to: left(JUNCTION, 75), at: 4.6, label: "lab API · webhooks", labelAt: 0.6 },
  { from: right(SITE, 110), to: left(STRIPE, 50), at: 5.2, label: "Checkout · webhooks", labelAt: 0.6 },
  { from: right(WORKER, 680), to: left(POOL, 100), at: 6.4, label: "ORDERS_POOL" }
]

const Chip = ({ name, note }: { name: string; note: string }) => (
  <div style={{ border: `1px solid ${C.vein}`, background: C.void, padding: "10px 14px", flex: 1 }}>
    <div style={{ fontSize: 21 }}>{name}</div>
    <Mono>{note}</Mono>
  </div>
)

export const Architecture = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <DiagramScene kicker="the system" title="One Worker, one workflow pool">
      <Wires wires={WIRES} />
      <Node box={AGENT} title="agent" at={0.4} surface={C.void}>
        Claude, ChatGPT, any MCP client
      </Node>
      <Node box={BROWSER} title="browser" at={0.6} surface={C.void}>
        the patient: quote page, orders page
      </Node>
      <Node box={WORKER} title="bloodwork worker" at={0.3} surface={C.void}>
        <div style={{ height: "100%" }} />
      </Node>
      <Node box={MCP} title="mcp.bloodwork.sh" at={0.9}>
        Stateless MCP 2026-07-28, wrapped in withLegacyClients
        <Mono>the tools · the MCP App · events/*</Mono>
      </Node>
      <Node box={SITE} title="bloodwork.sh" at={1.1}>
        The site, quote and orders pages, webhooks
        <Mono>/q/&lt;id&gt; · /orders · /webhooks/junction · /webhooks/stripe</Mono>
      </Node>
      <div
        style={{
          position: "absolute",
          left: 490,
          top: 670,
          width: 620,
          display: "grid",
          gap: 14,
          ...rise(frame, fps, 2.4)
        }}
      >
        <div style={{ display: "flex", gap: 14 }}>
          <Chip name="D1" note="quotes · orders · events" />
          <Chip name="D1 feedback" note="shared, every server" />
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          <Chip name="R2" note="the picker's map tiles" />
          <Chip name="Email Sending" note="hello@bloodwork.sh" />
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          <Chip name="crons" note="*/5: event redelivery · hourly: tracking, reminders, retention" />
        </div>
      </div>
      <Node box={POOL} title="orderspool" at={6.2}>
        Effect Cluster on Durable Objects
        <Mono>order workflows: Junction, Stripe, D1, Email</Mono>
      </Node>
      <Node box={JUNCTION} title="junction" at={4.4} surface={C.void}>
        Lab API and webhooks
        <Mono>Quest · Labcorp</Mono>
      </Node>
      <Node box={STRIPE} title="stripe" at={5} surface={C.void}>
        Checkout, refunds
      </Node>
      <Node box={MPP} title="mpp" at={3.2} surface={C.void}>
        <Mono color={C.bone}>Tempo</Mono>
      </Node>
      <Node box={X402} title="x402" at={3.6} surface={C.void}>
        <Mono color={C.bone}>Base, via Coinbase CDP</Mono>
      </Node>
    </DiagramScene>
  )
}
