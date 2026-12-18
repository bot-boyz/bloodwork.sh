import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs TestWell",
  description:
    "TestWell sells Quest and Labcorp tests, and its MCP server checks out with a Stripe shared payment token where the platform has one; bloodwork.sh costs less on the tests compared here, and its agent orders with no account and pays from its own wallet.",
  answer:
    "bloodwork.sh is cheaper: at TestWell [ApoB is $34.49 at Quest or $45.99 at Labcorp, $28.49 or $39.99 plus a $6 lab processing fee](source:testwell-apolipoprotein-b), while ApoB through bloodwork.sh is {card:apob:quest} at Quest today, with the physician’s order and the draw included. Both offer Quest and Labcorp. TestWell’s MCP server [creates a checkout and charges a Stripe shared payment token the platform supplies](source:testwell-developers), [following ChatGPT’s payment-sheet contract](source:testwell-developers); where the platform has none, the agent [sends you to pay online](source:testwell-developers). bloodwork.sh’s agent places the order with no account and can pay from its own wallet, or by card with a Stripe shared payment token. TestWell also serves [New York and New Jersey, through BioReference](source:testwell-developers), where bloodwork.sh doesn’t sell.",
  columns: ["bloodwork.sh", "TestWell"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[$34.49 at Quest or $45.99 at Labcorp: $28.49 or $39.99 plus the $6 fee](source:testwell-apolipoprotein-b)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:labcorp} at Labcorp, {card:lpa:quest} at Quest",
      "[$38.39 at Quest or $40.99 at Labcorp: $32.39 or $34.99 plus the $6 fee](source:testwell-lipoprotein-a)"
    ],
    [
      "Lipid panel and HbA1c",
      "Lipid panel from {card:lipid-panel:quest} at Quest; HbA1c from {card:hba1c:quest} at Quest",
      "Lipid panel [$25.89 at Quest or $30.99 at Labcorp](source:testwell-lipid-panel); HbA1c [$24.79 at Quest or $28.99 at Labcorp](source:testwell-hemoglobin-a1c); each with [the $6 fee](source:testwell-developers) included"
    ],
    [
      "Membership and fees",
      "No membership. The price includes the physician’s order and the draw, charged once per order",
      "[No membership fees](source:testwell-pricing); [one $6 lab processing fee per order, never a draw, physician or service fee](source:testwell-developers)"
    ],
    ["Account", "None. You confirm each order by an emailed link", "[Created at checkout](source:testwell-llms)"],
    [
      "How you order",
      "Your AI agent, over MCP: it searches tests, finds a draw time near your ZIP, quotes the total and places the order once you confirm",
      "On the website, or through your AI agent over MCP: their [checkout tools create the order and charge a Stripe shared payment token the platform supplies](source:testwell-developers), and without one the agent [hands you a prefilled cart to pay in a browser](source:testwell-developers). [After payment you get an email link to add date of birth, sex, phone and consent](source:testwell-developers)"
    ],
    [
      "Payment",
      "The agent pays from its wallet over x402 or MPP (stablecoin, 3% less than card), by card over MPP with a Stripe shared payment token, or hands you a Stripe card checkout page",
      "[Cards, Apple Pay, Google Pay and HSA/FSA cards](source:testwell-terms) on the website. From an agent, [a Stripe shared payment token](source:testwell-developers) the platform obtains, [following ChatGPT’s payment-sheet contract](source:testwell-developers)"
    ],
    [
      "Labs and where they can’t sell",
      "Quest or Labcorp; not in New York, New Jersey or Rhode Island; adults 18+",
      "[Quest, Labcorp and BioReference](source:testwell-home), with [New York and New Jersey drawn at BioReference](source:testwell-developers); [Rhode Island is the only state excluded](source:testwell-home); [18+](source:testwell-terms)"
    ],
    [
      "Results",
      "To you, and to your agent as data if you said yes at consent",
      "[In your portal, downloadable as a PDF](source:testwell-home), [reviewed by a licensed physician](source:testwell-home); their tools [never return a person’s results](source:testwell-developers)"
    ],
    [
      "Turnaround",
      "Per test: ApoB typically {turnaround:apob:quest} at Quest",
      "[Most results in 1–3 business days after the lab visit](source:testwell-home)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is TestWell cheaper than bloodwork.sh?",
      answer:
        "Not on the tests we compared. With [its $6 fee per order](source:testwell-developers), TestWell charges [$34.49 for ApoB at Quest](source:testwell-apolipoprotein-b), [$38.39 for Lp(a) at Quest](source:testwell-lipoprotein-a), [$25.89 for a lipid panel at Quest](source:testwell-lipid-panel) and [$24.79 for HbA1c at Quest](source:testwell-hemoglobin-a1c). Through bloodwork.sh, ApoB is {card:apob:quest} at Quest, Lp(a) {card:lpa:quest}, a lipid panel {card:lipid-panel:quest} and HbA1c {card:hba1c:quest}, each with the physician’s order and the draw included."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that TestWell doesn’t?",
      answer:
        "With bloodwork.sh there’s no account: the agent places the order, you confirm by an emailed link, and the agent can pay from its own wallet over x402 or MPP, stablecoin rails TestWell doesn’t list. It can also pay by card with a Stripe shared payment token. TestWell’s agent pays only with a [Stripe shared payment token from the platform](source:testwell-developers); on a platform without one it [hands you a prefilled cart](source:testwell-developers), and [ordering on the website creates an account](source:testwell-llms). After you order through bloodwork.sh, your agent can read the results as data if you agreed; TestWell’s tools [never return a person’s results, account or order data](source:testwell-developers)."
    },
    {
      id: "verdict",
      question: "Should you use TestWell or bloodwork.sh?",
      answer:
        "For a draw in New York or New Jersey, TestWell is the better buy. bloodwork.sh fits if you want a lower price on the tests compared here, your agent to order with no account, pay over x402 or MPP, and read your results as data."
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
