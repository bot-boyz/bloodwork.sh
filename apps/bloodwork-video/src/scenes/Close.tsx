import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { Wordmark } from "../ui/Wordmark"
import { Centred } from "../ui/keepOut"
import { rise } from "../ui/motion"

/** Where the code is. */
const REPO = "github.com/bot-boyz/bloodwork.sh"

// What it's built on (apps/bloodwork's alchemy.run.ts and bindings.ts, e2e/bloodwork*.ts), and the repo.
const STACK = [
  "Effect v4, end to end",
  "Cloudflare Workers, D1, R2, Email and Durable Objects, declared in alchemy",
  "e2e suites against Junction's sandbox, Stripe test mode and testnet wallets"
]

export const Close = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <AbsoluteFill style={{ background: C.void, fontFamily: SANS, color: C.bone }}>
      <Centred style={{ left: 160, right: 160 }}>
        <div style={{ ...rise(frame, fps, 0.2) }}>
          <Wordmark height={60} />
        </div>
        <ul style={{ margin: "56px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 14 }}>
          {STACK.map((line, i) => (
            <li key={line} style={{ fontSize: 32, color: C.ash, ...rise(frame, fps, 0.8 + i * 0.4) }}>
              <span style={{ fontFamily: MONO, color: C.arterial }}>+ </span>
              {line}
            </li>
          ))}
        </ul>
        <p style={{ margin: "64px 0 0", fontFamily: MONO, fontSize: 44, ...rise(frame, fps, 2.6) }}>{REPO}</p>
      </Centred>
    </AbsoluteFill>
  )
}
