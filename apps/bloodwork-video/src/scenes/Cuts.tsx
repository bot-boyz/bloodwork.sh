import { CodeScene } from "../ui/Code"

// The cut-aways to the code. Each callout's lines are the source's own (scripts/excerpts.ts names them); VO.md's
// notes cite the same lines.

export const MonetizationCode = () => (
  <CodeScene
    kicker="effect-monetization, my library"
    title="Settled before the order exists"
    excerpt="monetization"
    size={16}
    callouts={[
      {
        block: 0,
        lines: [95, 96],
        at: 0.9,
        note: "The paywall pays first. Only a receipt reaches order's handler, so the lab order follows the money."
      },
      { block: 1, lines: [215, 219], at: 2.6, note: "pay is verify, then settle, as one effect." },
      {
        block: 1,
        lines: [196, 197],
        at: 4,
        note: "Settling is uninterruptible: a dropped client can't abandon a payment in flight."
      },
      {
        block: 2,
        lines: [276, 279],
        at: 5.4,
        note: "A settle answer that isn't a success is a refusal, Coinbase's transaction-less ones included (0.8.0)."
      },
      { block: 3, lines: [84, 115], at: 6.9, note: "Two rails to my wallet: MPP on Tempo, x402 on Base." }
    ]}
  />
)
