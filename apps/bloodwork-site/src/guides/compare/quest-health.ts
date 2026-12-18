import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Quest Health",
  description:
    "Quest Health sells Quest’s own blood tests online; bloodwork.sh lets an AI agent order Quest or Labcorp tests and pay inside the conversation. bloodwork.sh costs less per test today.",
  answer:
    "bloodwork.sh is cheaper on the single tests we compared: at Quest Health [a lipid panel is $65, $59 plus a $6 physician service fee](source:quest-health-94355m), where bloodwork.sh’s is {card:lipid-panel:quest} with the physician’s order and the draw included. Both draw at a Quest patient service center with a physician’s order. Quest Health is [bought online on questhealth.com](source:quest-health-help-center) and sells Quest tests only. bloodwork.sh is an MCP server for AI agents: your agent orders at Quest or Labcorp, you confirm by an emailed link, and the agent pays in the conversation or hands you a card checkout page.",
  columns: ["bloodwork.sh", "Quest Health"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[Only in a heart panel with Lp(a) and hs-CRP, $221: $215 plus a $6 physician service fee](source:quest-health-14004m)"
    ],
    [
      "Lipid panel",
      "From {card:lipid-panel:quest} at Quest",
      "[$65: $59 plus a $6 physician service fee](source:quest-health-94355m)"
    ],
    [
      "HbA1c",
      "From {card:hba1c:quest} at Quest",
      "[$45: $39 plus a $6 physician service fee](source:quest-health-496m)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:quest} at Quest, {card:lpa:labcorp} at Labcorp",
      "[$51: $45 plus a $6 physician service fee](source:quest-health-34604m)"
    ],
    [
      "Fees and physician’s order",
      "Included in the price: the physician’s order and the draw, charged once per order",
      "[Draw included](source:quest-health-help-center); [physician oversight by PWNHealth](source:quest-health-help-center), [a $6 physician service fee per test](source:quest-health-94355m)"
    ],
    [
      "Account",
      "None; you confirm each order by an emailed link",
      "[A valid email, then test registration before the draw](source:quest-health-purchasing-a-quest-test)"
    ],
    [
      "How you order",
      "Your AI agent (Claude, ChatGPT, Claude Code, Codex, Cursor) over MCP: it finds the test, a draw time near your ZIP, quotes the total and pays",
      "[Online on questhealth.com](source:quest-health-help-center); ordering through an AI agent is not stated on their site"
    ],
    [
      "Payment",
      "The agent’s wallet over MPP or x402 (3% less than card), or a Stripe card checkout page",
      "[Visa, Mastercard, Amex, Discover, debit, Apple Pay](source:quest-health-payment-options), [Klarna and Affirm](source:quest-health-payment-options), [HSA/FSA](source:quest-health-help-center)"
    ],
    [
      "Labs and states",
      "Walk-in at Quest or Labcorp; every state except NY, NJ and RI; adults 18+",
      "[Quest patient service centers](source:quest-health-help-center), or [in-home collection for $99 more](source:quest-health-10231m) where offered; [not in Arizona, Hawaii or Puerto Rico](source:quest-health-purchasing-a-quest-test); [18+](source:quest-health-help-center)"
    ],
    [
      "Results",
      "To you, and to your agent as data if you agreed at consent; lipid panel typically {turnaround:lipid-panel:quest}",
      "[A secure email link](source:quest-health-getting-lab-test-results), [also in MyQuest if you have an account](source:quest-health-34604m); [lipid panel in 1–2 business days](source:quest-health-94355m)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is Quest Health cheaper?",
      answer:
        "Not on the tests we compared. With [its $6 physician service fee](source:quest-health-94355m), Quest Health charges [$65 for a lipid panel](source:quest-health-94355m), [$45 for HbA1c](source:quest-health-496m) and [$51 for Lp(a)](source:quest-health-34604m). bloodwork.sh’s prices at Quest are {card:lipid-panel:quest}, {card:hba1c:quest} and {card:lpa:quest} for the same tests, with the physician’s order and the draw included. Quest Health sells ApoB only inside [a heart panel at $221 with the fee](source:quest-health-14004m), with Lp(a) and hs-CRP. Through bloodwork.sh, ApoB alone is {card:apob:quest}, and the same three markers in one order cost less than that panel."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Quest Health doesn’t?",
      answer:
        "It lets an AI agent place and pay for the order in the conversation, with no account. The agent searches the test, picks a patient service center and draw time near your ZIP, and quotes the total; you confirm by an emailed link, which also asks whether the agent may see your results. It orders at Labcorp as well as Quest, so the agent can choose the lab with the nearer draw site or the lower price. If you said yes, results come back to the agent as data. Quest Health offers [in-home collection](source:quest-health-10231m), which bloodwork.sh doesn’t: every bloodwork.sh draw is a walk-in."
    },
    {
      id: "verdict",
      question: "Which should you use?",
      answer:
        "Use Quest Health if you want [Klarna or Affirm](source:quest-health-payment-options) or [a draw at home](source:quest-health-10231m). Use bloodwork.sh if you want a lower price on the tests compared here, your agent to order and pay for the test inside the conversation without an account, to choose between Quest and Labcorp, and to read the results as data."
    },
    {
      id: "next",
      question: "How do I try bloodwork.sh?",
      answer:
        "Paste the setup prompt beside the answer at the top of this page into your agent, then ask it to “test my ApoB”. It searches the test, finds a draw time near you and quotes the total before anything is ordered. See every Quest test it can order on [the Quest page](/labs/quest)."
    }
  ],
  ask: "test my ApoB"
} satisfies ComparisonContent
