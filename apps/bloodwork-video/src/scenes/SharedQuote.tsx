import type { ReactNode } from "react"
import { useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { QUOTE_ID } from "../data"
import { Check } from "../ui/Check"
import { DiagramScene, type Wire, Wires } from "../ui/Diagram"
import { Frame } from "../ui/Frame"
import { rise } from "../ui/motion"

// A quote is one object every view shares: its row in D1 and its event log (apps/bloodwork's quotes.ts `save`, one
// batch that writes the row and appends `quote.updated`). The agent reads it over MCP (get_order, events/poll or an
// event webhook); the widget and the quote page each poll `/q/<id>/state` every 5 s (QuoteStatus.tsx, useQuote.ts);
// the page posts consent to `/q/<id>/consent`; the orders page, reached by an emailed link, flips results sharing.
// Each view is drawn as a small piece of its own UI. Consent lands on the page at CONSENT, and the row, the widget and
// the agent follow.

const CONSENT = 4.2

const SHORT_ID = `${QUOTE_ID.slice(0, 8)}…`

const Label = ({ children }: { children: ReactNode }) => (
  <p style={{ margin: "0 0 12px", fontFamily: MONO, fontSize: 20, color: C.arterial }}>{children}</p>
)

/** A browser window: its address bar, then the page. */
const Browser = ({ url, children }: { url: string; children: ReactNode }) => (
  <div style={{ border: `1px solid ${C.vein}`, background: C.crypt }}>
    <div
      style={{
        padding: "10px 16px",
        borderBottom: `1px solid ${C.vein}`,
        fontFamily: MONO,
        fontSize: 17,
        color: C.ash,
        display: "flex",
        gap: 8
      }}
    >
      {["close", "minimise", "zoom"].map((dot) => (
        <span key={dot} style={{ width: 10, height: 10, marginTop: 6, background: C.vein, display: "inline-block" }} />
      ))}
      <span style={{ marginLeft: 8 }}>{url}</span>
    </div>
    <div style={{ padding: "18px 20px", fontFamily: SANS, fontSize: 22 }}>{children}</div>
  </div>
)

export const SharedQuote = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const given = frame >= CONSENT * fps
  const seen = (delay: number) => frame >= (CONSENT + delay) * fps

  const WIRES: readonly Wire[] = [
    { from: [560, 370], to: [700, 465], at: 1.6, label: "events" },
    { from: [560, 650], to: [700, 505], at: 2.2, label: "polls 5s" },
    { from: [1360, 370], to: [1220, 465], at: 2.8, label: "consent" },
    { from: [1360, 650], to: [1220, 505], at: 3.4, label: "sharing" }
  ]

  return (
    <DiagramScene kicker="the quote" title="One object, every view">
      <Wires wires={WIRES} />

      <div style={{ position: "absolute", left: 120, top: 260, width: 440, ...rise(frame, fps, 1.2) }}>
        <Label>agent</Label>
        <Frame surface={C.crypt} style={{ padding: "20px 22px", fontFamily: MONO, fontSize: 19, lineHeight: 1.7 }}>
          <div>
            <span style={{ color: C.arterial }}>● </span>
            <span style={{ color: C.ash }}>bloodwork.sh</span> get_order
          </div>
          <div style={{ opacity: seen(1.6) ? 1 : 0 }}>
            <span style={{ color: C.arterial }}>● </span>
            <span style={{ color: C.ash }}>event</span> consent.given
          </div>
        </Frame>
      </div>

      <div style={{ position: "absolute", left: 120, top: 540, width: 440, ...rise(frame, fps, 1.8) }}>
        <Label>widget</Label>
        <Frame surface={C.crypt} style={{ padding: "20px 22px" }}>
          <div style={{ fontFamily: MONO, fontSize: 17, display: "flex", alignItems: "center", gap: 8, color: C.ash }}>
            <span style={{ width: 10, height: 10, background: C.arterial, display: "inline-block" }} /> bloodwork.sh
          </div>
          <div
            style={{
              marginTop: 12,
              fontFamily: SANS,
              fontSize: 26,
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: seen(1) ? C.bone : C.ash
            }}
          >
            {seen(1) ? <Check size={22} color={C.arterial} /> : null}
            {seen(1) ? "Consent given" : "Waiting for consent"}
          </div>
        </Frame>
      </div>

      <div style={{ position: "absolute", left: 700, top: 375, width: 520, ...rise(frame, fps, 0.6) }}>
        <Label>quote · D1</Label>
        <div style={{ border: `1px solid ${C.arterial}`, background: C.oxblood, fontFamily: MONO, fontSize: 19 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1.1fr 1.2fr",
              padding: "10px 16px",
              color: C.ash,
              borderBottom: `1px solid ${C.clot}`
            }}
          >
            <span>id</span>
            <span>consented_at</span>
            <span>results_opt_in</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.1fr 1.2fr", padding: "12px 16px" }}>
            <span>{SHORT_ID}</span>
            <span style={{ color: given ? C.plasma : C.ash }}>{given ? "09:12" : "null"}</span>
            <span style={{ color: given ? C.plasma : C.ash }}>{given ? "1" : "null"}</span>
          </div>
        </div>
        <div style={{ marginTop: 14, fontFamily: MONO, fontSize: 17, color: C.ash, lineHeight: 1.6 }}>
          <div>+ quote.updated · agent</div>
          <div style={{ opacity: given ? 1 : 0, color: C.plasma }}>+ quote.updated · patient</div>
        </div>
      </div>

      <div style={{ position: "absolute", left: 1360, top: 260, width: 440, ...rise(frame, fps, 2.4) }}>
        <Label>quote page</Label>
        <Browser url={`bloodwork.sh/q/${SHORT_ID}`}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 16px",
              background: given ? C.crypt : C.arterial,
              color: given ? C.arterial : C.void,
              border: `1px solid ${C.arterial}`,
              fontWeight: 500
            }}
          >
            {given ? <Check size={20} color={C.arterial} /> : null}
            {given ? "Consent given" : "Give consent"}
          </div>
        </Browser>
      </div>

      <div style={{ position: "absolute", left: 1360, top: 540, width: 440, ...rise(frame, fps, 3) }}>
        <Label>orders page</Label>
        <Browser url="bloodwork.sh/orders">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>Share results</span>
            <span
              style={{
                width: 52,
                height: 28,
                background: C.arterial,
                display: "flex",
                justifyContent: "flex-end",
                padding: 3,
                boxSizing: "border-box"
              }}
            >
              <span style={{ width: 22, height: 22, background: C.void }} />
            </span>
          </div>
        </Browser>
      </div>
    </DiagramScene>
  )
}
