import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Labcorp OnDemand",
  description:
    "Labcorp OnDemand sells Labcorp’s own blood tests online; bloodwork.sh lets an AI agent order Labcorp or Quest tests and pay inside the conversation. bloodwork.sh costs less per test today.",
  answer:
    "bloodwork.sh is cheaper on single tests today: at Labcorp OnDemand [an ApoB test is $69](source:labcorp-ondemand-apob-test), where bloodwork.sh charges {card:apob:labcorp} at Labcorp and from {card:apob:quest} at Quest. Both include the physician’s order and the draw in the price. Labcorp OnDemand is [bought on its website](source:labcorp-ondemand-home) and [needs an account](source:labcorp-ondemand-why-do-i-need-to-create-an-account). bloodwork.sh has no account: your agent orders at Labcorp or Quest, you confirm by an emailed link, and the agent pays in the conversation or hands you a card checkout page.",
  columns: ["bloodwork.sh", "Labcorp OnDemand"],
  rows: [
    [
      "ApoB",
      "{card:apob:labcorp} at Labcorp, from {card:apob:quest} at Quest",
      "[$69](source:labcorp-ondemand-apob-test)"
    ],
    [
      "Lipid panel",
      "{card:lipid-panel:labcorp} at Labcorp, {card:lipid-panel:quest} at Quest",
      "[$59](source:labcorp-ondemand-cholesterol-test-lipid-panel)"
    ],
    [
      "HbA1c",
      "{card:hba1c:labcorp} at Labcorp, from {card:hba1c:quest} at Quest",
      "[$39](source:labcorp-ondemand-diabetes-risk-hba1c-test)"
    ],
    [
      "Lp(a)",
      "{card:lpa:labcorp} at Labcorp, from {card:lpa:quest} at Quest",
      "[$49](source:labcorp-ondemand-lipoprotein-a-test)"
    ],
    [
      "Fees and physician’s order",
      "Included in the price: the physician’s order and the draw, charged once per order",
      "[The ordering provider’s fee is in each test’s price](source:labcorp-ondemand-how-do-i-get-a-physician-order-for-testi); [nothing is due at the lab](source:labcorp-ondemand-are-there-any-additional-fees-at-the-lab)"
    ],
    [
      "Account",
      "None; you confirm each order by an emailed link",
      "[Required to see results](source:labcorp-ondemand-why-do-i-need-to-create-an-account); [optional subscriptions price eligible tests lower](source:labcorp-ondemand-how-do-subscriptions-work)"
    ],
    [
      "How you order",
      "Your AI agent (Claude, ChatGPT, Claude Code, Codex, Cursor) over MCP: it finds the test, a draw time near your ZIP, quotes the total and pays",
      "[On the Labcorp OnDemand website](source:labcorp-ondemand-home); ordering through an AI agent is not stated on their site"
    ],
    [
      "Payment",
      "The agent’s wallet over MPP or x402 (3% less than card), or a Stripe card checkout page",
      "[HSA/FSA cards with a Visa or Mastercard logo](source:labcorp-ondemand-can-i-use-my-hsa-or-fsa-dollars-to-pay-f); other methods not stated on their site"
    ],
    [
      "Labs and states",
      "Walk-in at Labcorp or Quest; every state except NY, NJ and RI; adults 18+",
      "[In person at a Labcorp location](source:labcorp-ondemand-apob-test); [no draw sites in Hawaii, Maine or North Dakota](source:labcorp-ondemand-where-do-i-go-for-testing); [18+ for in-lab tests](source:labcorp-ondemand-where-do-i-go-for-testing); excluded states not stated on their site"
    ],
    [
      "Results",
      "To you, and to your agent as data if you agreed at consent; ApoB typically {turnaround:apob:labcorp} at Labcorp",
      "[In your Labcorp Patient account](source:labcorp-ondemand-apob-test), [as a downloadable report](source:labcorp-ondemand-how-do-i-download-or-print-my-results-re) or [in Apple Health](source:labcorp-ondemand-i-want-my-test-results-to-appear-in-my-a); [ApoB in 1–2 days from the lab’s receipt](source:labcorp-ondemand-apob-test)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is Labcorp OnDemand cheaper?",
      answer:
        "Not on the tests we compared. Labcorp OnDemand lists [ApoB at $69](source:labcorp-ondemand-apob-test), [a lipid panel at $59](source:labcorp-ondemand-cholesterol-test-lipid-panel), [HbA1c at $39](source:labcorp-ondemand-diabetes-risk-hba1c-test) and [Lp(a) at $49](source:labcorp-ondemand-lipoprotein-a-test), with the provider’s fee and the draw included. bloodwork.sh’s prices at Labcorp are {card:apob:labcorp}, {card:lipid-panel:labcorp}, {card:hba1c:labcorp} and {card:lpa:labcorp} for the same tests, and several tests in one order cost less than their single prices added. Labcorp OnDemand’s [subscriptions price eligible tests lower](source:labcorp-ondemand-how-do-subscriptions-work); we haven’t compared those prices."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Labcorp OnDemand doesn’t?",
      answer:
        "It lets an AI agent place and pay for the order in the conversation, with no account. The agent searches the test, picks a patient service center and draw time near your ZIP, and quotes the total; you confirm by an emailed link, which also asks whether the agent may see your results. It orders at Quest as well as Labcorp, so the agent can pick the lab with the nearer draw site or the lower price. If you said yes, results come back to the agent as data it can read."
    },
    {
      id: "verdict",
      question: "Which should you use?",
      answer:
        "Use Labcorp OnDemand if you want [a repeat test on subscription](source:labcorp-ondemand-how-do-subscriptions-work) or [results in Apple Health](source:labcorp-ondemand-i-want-my-test-results-to-appear-in-my-a). Use bloodwork.sh if you want a lower price on the tests compared here, your agent to order and pay for the test inside the conversation without an account, to choose between Labcorp and Quest, and to read the results as data."
    },
    {
      id: "next",
      question: "How do I try bloodwork.sh?",
      answer:
        "Paste the setup prompt beside the answer at the top of this page into your agent, then ask it to “test my ApoB”. It searches the test, finds a draw time near you and quotes the total before anything is ordered. See every Labcorp test it can order on [the Labcorp page](/labs/labcorp)."
    }
  ],
  ask: "test my ApoB"
} satisfies ComparisonContent
