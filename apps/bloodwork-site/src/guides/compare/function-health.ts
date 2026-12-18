import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Function Health and Superpower",
  description:
    "Function Health and Superpower are yearly memberships with a broad panel drawn at Quest or at home; bloodwork.sh sells single blood tests at Quest or Labcorp that your AI agent orders and pays for, with no membership or account.",
  answer:
    "Function Health is a membership: [$365 a year](source:function-pricing) for [160+ lab tests a year](source:function-llms), with ApoB and Lp(a) [among them](source:function-faq), drawn at Quest or at home. Superpower is a membership too: [$199 a year](source:superpower-home) for [one 100+ biomarker test a year](source:superpower-home), with [ApoB and HbA1c in its panel](source:superpower-baseline-blood-panel). bloodwork.sh sells one test at a time, with no membership or account: your AI agent orders it at Quest or Labcorp and can pay inside the conversation. If you’ll use the full panel, either membership costs far less per test. ApoB alone through bloodwork.sh is from {card:apob:quest} at Quest today.",
  columns: ["bloodwork.sh", "Function Health"],
  rows: [
    [
      "ApoB, Lp(a) and HbA1c",
      "ApoB from {card:apob:quest} at Quest, Lp(a) from {card:lpa:labcorp} at Labcorp, HbA1c from {card:hba1c:quest} at Quest, each ordered alone",
      "Included in the membership: [ApoB and Lp(a)](source:function-faq), [HbA1c](source:function-faq). A single-test price is not stated on their site."
    ],
    [
      "Membership and fees",
      "None. You pay per order, and the price includes the physician’s order and the draw, charged once per order",
      "[$365 a year, billed annually](source:function-pricing), [tested twice a year and on demand](source:function-pricing); [$340 a year for each added family member](source:function-faq)"
    ],
    [
      "Account",
      "None. You confirm each order by an emailed link",
      "[Required: buy the membership, then set up an account](source:function-faq)"
    ],
    [
      "How you order",
      "Your AI agent, over MCP: it searches tests, finds a draw time near your ZIP, quotes the total and places the order once you confirm",
      "In the account, where [add-ons and re-tests are bought](source:function-faq). Members can [connect Function to ChatGPT, Claude and Perplexity](source:function-faq); ordering through an agent is not stated on their site."
    ],
    [
      "Payment",
      "The agent pays from its wallet over x402 or MPP (stablecoin, 3% less than card), or hands you a Stripe card checkout page",
      "[Processed by Stripe](source:function-faq); [HSA/FSA eligible, with an itemized receipt](source:function-faq); [no insurance](source:function-faq)"
    ],
    [
      "Labs and draws",
      "Quest or Labcorp, walk-in at a patient service center; no at-home draws",
      "[2000+ Quest locations, or an at-home draw](source:function-pricing)"
    ],
    [
      "Where they can’t sell",
      "New York, New Jersey and Rhode Island; adults 18+",
      "Their pages differ: the FAQ says [48 states, not yet Rhode Island, Hawai‘i or Puerto Rico](source:function-faq); the pricing page says its price applies [in all states except New York and New Jersey](source:function-pricing). [18+ and not currently pregnant](source:function-faq)."
    ],
    [
      "Results",
      "To you, and to your agent as data if you said yes at consent",
      "[In your account, downloadable as a PDF](source:function-faq); [clinicians review every result](source:function-pricing)"
    ],
    [
      "Turnaround",
      "Per test: ApoB typically {turnaround:apob:quest} at Quest",
      "[First results typically within 48 hours of testing](source:function-faq)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Are Function Health and Superpower cheaper than bloodwork.sh?",
      answer:
        "Per test, yes, if you use what the membership includes: [$365 a year](source:function-pricing) covers [160+ lab tests over two draws](source:function-llms). If you want only a few tests, bloodwork.sh costs less than either year: ApoB alone is {card:apob:quest} at Quest and Lp(a) {card:lpa:labcorp} at Labcorp, and several tests in one order share one physician’s order and draw. Function [doesn’t refund prior payments](source:function-faq). Superpower’s year costs [$199](source:superpower-home) ([$179 in its Black Friday sale](source:superpower-home) when we checked)."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Function Health doesn’t?",
      answer:
        "Your agent places the order. It searches tests, finds a Quest or Labcorp draw time near your ZIP and quotes the total. Once you confirm by an emailed link, it pays from its wallet over x402 or MPP, or hands you a Stripe card checkout. Results reach you, and reach the agent as data if you agreed. Function starts in its own account: [you buy the membership, then set up an account](source:function-faq). Members can [connect Function to ChatGPT, Claude and Perplexity](source:function-faq) to bring results into a chat, but ordering that way is not stated on their site. bloodwork.sh also offers Labcorp, where Function lists [Quest locations or an at-home draw](source:function-pricing)."
    },
    {
      id: "states",
      question: "Which states does Function Health serve?",
      answer:
        "Function’s own pages disagree. Its FAQ says it’s offered [across 48 states, but not yet Rhode Island, Hawai‘i or Puerto Rico](source:function-faq). Its pricing page applies the membership price [in all states except New York and New Jersey](source:function-pricing), and the FAQ adds that [testing in New York and New Jersey can cost more](source:function-faq). Check with Function for your state. bloodwork.sh sells in every state except New York, New Jersey and Rhode Island, Hawaii included."
    },
    {
      id: "superpower",
      question: "How does Superpower compare with bloodwork.sh?",
      answer:
        "Superpower’s membership is [$199 a year](source:superpower-home) and includes [one comprehensive blood test a year](source:superpower-home). That panel [includes everything in a standard comprehensive metabolic panel and CBC, plus ApoB](source:superpower-baseline-blood-panel) and [HbA1c](source:superpower-baseline-blood-panel), and is [processed by Quest Diagnostics](source:superpower-baseline-blood-panel). Extra tests are bought on top of the membership: Lp(a) is [a $79 add-on](source:superpower-lipoprotein-a). You [schedule the draw through the Superpower app, at home or at one of 2,000 Quest locations](source:superpower-how-it-works), and [results land in the Superpower app](source:superpower-home), [typically in about a week](source:superpower-home). [Members must be over 18](source:superpower-llms). Through bloodwork.sh, there’s no membership, app or account: your agent orders single tests, such as ApoB from {card:apob:quest} at Quest or Lp(a) from {card:lpa:labcorp} at Labcorp, at Quest or Labcorp, and pays in the conversation or hands you a card checkout page. Several tests in one order share one physician’s order and draw."
    },
    {
      id: "superpower-states",
      question: "Which states does Superpower serve?",
      answer:
        "Superpower’s panel is [available in 39 states and Washington, D.C.; New York and New Jersey residents get a BioReference version](source:superpower-baseline-blood-panel). Its FAQ says it is [not yet available in Alaska, Arkansas, Hawaii, Louisiana, Mississippi, North Dakota, Rhode Island, South Dakota and Wyoming](source:superpower-faqs). bloodwork.sh sells in every state except New York, New Jersey and Rhode Island, so it covers the other eight of those."
    },
    {
      id: "function-or-superpower",
      question: "Function Health or Superpower?",
      answer:
        "Function costs [$365 a year](source:function-pricing) for [160+ lab tests over two draws](source:function-llms); Superpower costs [$199 a year](source:superpower-home) for [one 100+ biomarker test a year](source:superpower-home), with [extra tests added through the app](source:superpower-home). Both draw at Quest or at home ([Function](source:function-pricing), [Superpower](source:superpower-how-it-works)). Function says [clinicians review every result](source:function-pricing); Superpower offers [Superpower AI and an on-demand care team](source:superpower-home) and can [sync Oura, Whoop and Apple Health](source:superpower-home). Neither takes insurance: Function [doesn’t accept it](source:function-faq) and Superpower [doesn’t at this time](source:superpower-faqs). Neither refunds: Function [doesn’t refund prior payments](source:function-faq) and Superpower [does not offer refunds at this time](source:superpower-faqs)."
    },
    {
      id: "verdict",
      question: "Should you use Function Health, Superpower or bloodwork.sh?",
      answer:
        "Function fits if you want [160+ tests a year](source:function-llms) with [clinician review of every result](source:function-pricing) and will pay for the year up front. Superpower fits if you want [one 100+ biomarker panel a year for $199](source:superpower-home), [an at-home draw](source:superpower-how-it-works) or your wearables’ data beside your results. bloodwork.sh fits if you want a few specific tests at Quest or Labcorp, ordered and paid for by your agent, with no membership or account."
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
