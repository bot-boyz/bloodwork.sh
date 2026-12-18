import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Picardo",
  description:
    "Picardo sells Labcorp tests for less, with MCP servers that hand back an order link; bloodwork.sh offers Quest and Labcorp, and its agent places and pays for the order in the conversation.",
  answer:
    "Picardo is cheaper per test: [ApoB is $8.40 on its own](source:picardo-167015) and [a draw at a Labcorp location is free](source:picardo-llms), while ApoB through bloodwork.sh is from {card:apob:labcorp} at Labcorp today. Both are built for AI agents with no sign-in. Picardo’s [MCP servers for Claude and ChatGPT](source:picardo-llms) return the catalogue and an order link, and the person checks out on a web page. bloodwork.sh’s agent places the order itself and can pay from its own wallet. Picardo is [Labcorp only](source:picardo-labs) and [doesn’t sell in eight states](source:picardo-llms); bloodwork.sh offers Quest and Labcorp in every state except New York, New Jersey and Rhode Island.",
  columns: ["bloodwork.sh", "Picardo"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[$8.40 on its own, at Labcorp](source:picardo-167015)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:labcorp} at Labcorp, {card:lpa:quest} at Quest",
      "[$16.00 on its own](source:picardo-120188)"
    ],
    [
      "Lipid panel and HbA1c",
      "Lipid panel from {card:lipid-panel:quest} at Quest; HbA1c from {card:hba1c:quest} at Quest",
      "Lipid panel [$4.50](source:picardo-303756); HbA1c [$4.00](source:picardo-001453)"
    ],
    [
      "Fees",
      "None on top. The price includes the physician’s order and the draw, charged once per order",
      "[The price is the whole cost](source:picardo-labs); [a Labcorp draw is free, an at-home draw $75](source:picardo-llms)"
    ],
    ["Account", "None", "[None to order](source:picardo-llms); [placing the order creates one](source:picardo-llms)"],
    [
      "How you order",
      "Your AI agent, over MCP: it searches tests, finds a draw time near your ZIP, quotes the total and places the order once you confirm by an emailed link",
      "[MCP servers for Claude and ChatGPT](source:picardo-llms) give the catalogue and [an order link](source:picardo-llms); [checkout is one web page](source:picardo-llms)"
    ],
    [
      "Payment",
      "The agent pays from its wallet over x402 or MPP (stablecoin, 3% less than card), or hands you a Stripe card checkout page",
      "[A card through Stripe, with Link turned on, so checkout accepts a Link Pay Token from Stripe’s Link Agent Wallet](source:picardo-llms)"
    ],
    [
      "Labs and draws",
      "Quest or Labcorp, walk-in at a patient service center; no at-home draws",
      "[Labcorp](source:picardo-labs), [1,029 tests](source:picardo-llms); [at-home draws where available](source:picardo-llms)"
    ],
    [
      "Where they can’t sell",
      "New York, New Jersey and Rhode Island; adults 18+",
      "[New York, New Jersey, Rhode Island, Pennsylvania, Maryland, Massachusetts, Hawaii and Maine; adults 18+](source:picardo-llms)"
    ],
    [
      "Results and turnaround",
      "To you, and to your agent as data if you said yes at consent. ApoB typically {turnaround:apob:labcorp} at Labcorp",
      "[In the Picardo app, which explains them](source:picardo-labs). [ApoB 1–2 days at Labcorp](source:picardo-167015)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is Picardo cheaper than bloodwork.sh?",
      answer:
        "Yes. Picardo charges [$8.40 for ApoB](source:picardo-167015), [$16.00 for Lp(a)](source:picardo-120188), [$4.50 for a lipid panel](source:picardo-303756) and [$4.00 for HbA1c](source:picardo-001453), and [a draw at a Labcorp location is free](source:picardo-llms). Through bloodwork.sh, ApoB is from {card:apob:labcorp} at Labcorp and Lp(a) from {card:lpa:labcorp}. Those prices include the physician’s order and the draw, and Picardo is still cheaper on every test compared here."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Picardo doesn’t?",
      answer:
        "Four things. The agent places the order and can pay for it from its wallet over x402 or MPP, where Picardo’s MCP returns [an order link and nothing is ordered until the order is paid](source:picardo-llms) on its checkout page (which [accepts a Link Pay Token from Stripe’s Link Agent Wallet](source:picardo-llms)). bloodwork.sh offers Quest as well as Labcorp, where Picardo is [Labcorp only](source:picardo-labs). It sells in Pennsylvania, Maryland, Massachusetts, Hawaii and Maine, which [Picardo excludes](source:picardo-llms). And results can go to your agent as data, where Picardo’s [arrive in the Picardo app](source:picardo-labs). Picardo offers [at-home draws where available](source:picardo-llms) and [an optional review with a Picardo doctor](source:picardo-labs); bloodwork.sh offers neither."
    },
    {
      id: "verdict",
      question: "Should you use Picardo or bloodwork.sh?",
      answer:
        "If you live in a state Picardo serves and a Labcorp draw suits you, Picardo costs less than bloodwork.sh. bloodwork.sh fits if you want Quest, live in Pennsylvania, Maryland, Massachusetts, Hawaii or Maine, or want your agent to pay in the conversation and read the results as data."
    },
    {
      id: "next",
      question: "How do I try bloodwork.sh?",
      answer:
        "Paste the setup prompt beside this answer into your agent (Claude, ChatGPT, Claude Code, Codex or Cursor), then ask it to “test my ApoB”. It quotes the total and a draw time near you before anything is ordered."
    }
  ],
  ask: "test my ApoB"
} satisfies ComparisonContent
