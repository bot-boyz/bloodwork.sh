import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Ulta Lab Tests",
  description:
    "Ulta Lab Tests sells Quest tests on its website, with a draw fee and an account; bloodwork.sh costs less on the tests compared here and lets an AI agent order at Quest or Labcorp with no account and pay inside the conversation.",
  answer:
    "bloodwork.sh is cheaper: at Ulta Lab Tests [ApoB is $49.90, a $36.95 test](source:ultalabtests-apob) plus [the $12.95 standard draw fee](source:ultalabtests-faq), while ApoB through bloodwork.sh is {card:apob:quest} at Quest today, with the draw included. Ulta Lab Tests sells [Quest lab tests](source:ultalabtests-early-black-friday) on its website, where you [create or log in to an account](source:ultalabtests-how-it-works) and pay by [credit or debit card](source:ultalabtests-faq). bloodwork.sh’s agent places the order at Quest or Labcorp with no account, you confirm by an emailed link, and the agent can pay from its own wallet. bloodwork.sh also sells in Hawaii, which Ulta Lab Tests [lists among the states where its service isn’t available](source:ultalabtests-how-it-works).",
  columns: ["bloodwork.sh", "Ulta Lab Tests"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[$49.90 at Quest: $36.95](source:ultalabtests-apob) plus [the draw fee](source:ultalabtests-faq)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:labcorp} at Labcorp, {card:lpa:quest} at Quest",
      "[$51.90 at Quest: $38.95](source:ultalabtests-lpa) plus [the draw fee](source:ultalabtests-faq)"
    ],
    [
      "Lipid panel, CMP, CBC and HbA1c",
      "Lipid panel from {card:lipid-panel:quest}, CMP from {card:cmp:quest}, CBC from {card:cbc:quest}, HbA1c from {card:hba1c:quest}, each at Quest",
      "Lipid panel [$35.90](source:ultalabtests-lipid-panel), CMP [$35.90](source:ultalabtests-cmp), CBC [$35.90](source:ultalabtests-cbc), HbA1c [$35.90](source:ultalabtests-a1c), each with [the draw fee](source:ultalabtests-faq) included"
    ],
    [
      "TSH, testosterone and vitamin D",
      "TSH from {card:tsh:quest}, testosterone from {card:testosterone:quest}, vitamin D from {card:vitamin-d:quest}, each at Quest",
      "TSH [$35.90](source:ultalabtests-tsh), total testosterone for adult men [$42.90](source:ultalabtests-testosterone), vitamin D [$59.90](source:ultalabtests-vitamin-d), each with [the draw fee](source:ultalabtests-faq) included"
    ],
    [
      "Fees and physician’s order",
      "The price includes the physician’s order and the draw, charged once per order",
      "A [$12.95 standard draw fee, higher at some collection sites, added at checkout](source:ultalabtests-faq); testing is [physician-approved](source:ultalabtests-about)"
    ],
    [
      "Discounts",
      "None; paying from an agent’s wallet is 3% less than card",
      "In its current promotion, [22% to 50% off all Quest lab tests and health panels with promo code ULTAEBF](source:ultalabtests-home), [no membership required](source:ultalabtests-early-black-friday)"
    ],
    [
      "Account",
      "None. You confirm each order by an emailed link",
      "[You create or log in to an account when you order](source:ultalabtests-how-it-works)"
    ],
    [
      "How you order",
      "Your AI agent, over MCP: it searches tests, finds a draw time near your ZIP, quotes the total and places the order once you confirm",
      "[On the website](source:ultalabtests-faq): you buy the tests, [print the lab requisition after checkout and take it to the patient service center](source:ultalabtests-how-it-works)"
    ],
    [
      "Payment",
      "The agent pays from its wallet over x402 or MPP (stablecoin, 3% less than card), or hands you a Stripe card checkout page",
      "[Major credit and debit cards and most HSA debit cards; no personal checks](source:ultalabtests-faq); [no insurance](source:ultalabtests-faq)"
    ],
    [
      "Labs and where they can’t sell",
      "Quest or Labcorp; not in New York, New Jersey or Rhode Island; adults 18+",
      "[Quest](source:ultalabtests-early-black-friday); [not available in Hawaii, New York, New Jersey or Rhode Island](source:ultalabtests-how-it-works)"
    ],
    [
      "Results",
      "To you, and to your agent as data if you said yes at consent",
      "[An email when they’re ready, then charts and PDFs in your online dashboard](source:ultalabtests-faq)"
    ],
    [
      "Turnaround",
      "Per test: ApoB typically {turnaround:apob:quest} at Quest, a lipid panel {turnaround:lipid-panel:quest}",
      "[Typically 1–3 business days after the draw; complex tests 7–10](source:ultalabtests-faq)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is Ulta Lab Tests cheaper than bloodwork.sh?",
      answer:
        "No, not on any test we compared, even with its [ULTAEBF promo code](source:ultalabtests-early-black-friday). For one test, Ulta Lab Tests charges [$49.90 for ApoB](source:ultalabtests-apob) with its [$12.95 standard draw fee](source:ultalabtests-faq); through bloodwork.sh, ApoB is {card:apob:quest} at Quest. For a panel, Ulta Lab Tests’ [CMP is $35.90 with the draw fee](source:ultalabtests-cmp) against bloodwork.sh’s {card:cmp:quest}. For several tests in one order, Ulta Lab Tests lists the [lipid panel](source:ultalabtests-lipid-panel), [CMP](source:ultalabtests-cmp), [CBC](source:ultalabtests-cbc) and [HbA1c](source:ultalabtests-a1c) at [$22.95 each](source:ultalabtests-home), with the [draw fee added at checkout](source:ultalabtests-faq). The same four through bloodwork.sh are from {card:lipid-panel:quest}, {card:cmp:quest}, {card:cbc:quest} and {card:hba1c:quest} as single tests, and quoted together they cost less than those added, because the physician’s order and the draw are charged once per order."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Ulta Lab Tests doesn’t?",
      answer:
        "It lets your agent do the ordering. Ulta Lab Tests orders on [its website](source:ultalabtests-faq), where you [create or log in to an account](source:ultalabtests-how-it-works) and [pay by credit or debit card](source:ultalabtests-faq). With bloodwork.sh there’s no account: the agent searches the test, finds a Quest or Labcorp patient service center and draw time near your ZIP, quotes the total, and you confirm by an emailed link. The agent can pay from its wallet over x402 or MPP, or hand you a Stripe card page. If you agreed at consent, your agent reads the results as data alongside the copy sent to you. bloodwork.sh offers Labcorp as well as Quest, and sells in Hawaii, which Ulta Lab Tests [doesn’t serve](source:ultalabtests-how-it-works)."
    },
    {
      id: "better",
      question: "When is Ulta Lab Tests the better pick?",
      answer:
        "When you want a deal on its own prices: its current [promo code ULTAEBF takes 22% to 50% off](source:ultalabtests-early-black-friday). When you want to pay with [an HSA debit card](source:ultalabtests-faq). When you want [over 2,000 lab tests and 400 lab panels](source:ultalabtests-home) to choose from in one catalog. And when you want results kept in [a dashboard that graphs them over time](source:ultalabtests-home), with [functional reference ranges](source:ultalabtests-home)."
    },
    {
      id: "verdict",
      question: "Should you use Ulta Lab Tests or bloodwork.sh?",
      answer:
        "For a large Quest catalog ordered yourself on a website, with results graphed over time, Ulta Lab Tests is the better buy. bloodwork.sh fits if you want a lower price on the tests compared here, your agent to order at Quest or Labcorp with no account, pay over x402 or MPP inside the conversation, and read your results as data."
    },
    {
      id: "next",
      question: "How do I try bloodwork.sh?",
      answer:
        "Paste the setup prompt beside this answer into your agent (Claude, ChatGPT, Claude Code, Codex or Cursor), then ask it to “test my ApoB”. It quotes the total and a draw time near you before anything is ordered. Browse what it can order on [the tests page](/tests)."
    }
  ],
  ask: "test my ApoB"
} satisfies ComparisonContent
