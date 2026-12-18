import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Goodlabs",
  description:
    "Goodlabs and bloodwork.sh both order cash-pay Quest and Labcorp blood tests. With the lab fee it adds to each visit, one test costs more at Goodlabs, which also needs an account; bloodwork.sh lets an AI agent order and pay inside the conversation with no account.",
  answer:
    "One test costs more at Goodlabs today: [an ApoB test is $24 at Quest, a $12 test](source:goodlabs-apolipoprotein-b) plus [the $12 lab fee per visit](source:goodlabs-billing-payments-hsa-fsa-receipts), where bloodwork.sh’s price is {card:apob:quest} with the physician’s order and the draw included. Both send you to Quest or Labcorp with a physician’s order included. Goodlabs [needs an account](source:goodlabs-order-quest-or-labcorp-tests-with-goodla), and its MCP server [can fill your cart](source:goodlabs-connect-ai) but [checkout happens on goodlabs.com](source:goodlabs-connect-ai). bloodwork.sh has no account: your agent quotes the order, you confirm by an emailed link, and the agent pays in the conversation or hands you a card checkout page.",
  columns: ["bloodwork.sh", "Goodlabs"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[$24 at Quest, $36 at Labcorp: $12 or $24](source:goodlabs-apolipoprotein-b) plus [the $12 lab fee](source:goodlabs-billing-payments-hsa-fsa-receipts)"
    ],
    [
      "Lipid panel",
      "From {card:lipid-panel:quest} at Quest, {card:lipid-panel:labcorp} at Labcorp",
      "[$20 at Quest, $27 at Labcorp: $8 or $15](source:goodlabs-lipid-panel) plus [the $12 lab fee](source:goodlabs-billing-payments-hsa-fsa-receipts)"
    ],
    [
      "HbA1c",
      "From {card:hba1c:quest} at Quest, {card:hba1c:labcorp} at Labcorp",
      "[$16 at Quest, $22 at Labcorp: $4 or $10](source:goodlabs-hemoglobin-a1c-hba1c) plus [the $12 lab fee](source:goodlabs-billing-payments-hsa-fsa-receipts)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:labcorp} at Labcorp, {card:lpa:quest} at Quest",
      "[$28 at Labcorp, $32 at Quest: $16 or $20](source:goodlabs-lipoprotein-a) plus [the $12 lab fee](source:goodlabs-billing-payments-hsa-fsa-receipts)"
    ],
    [
      "Fees and physician’s order",
      "Included in the price: the physician’s order and the draw, charged once per order",
      "[$12 lab fee per visit](source:goodlabs-billing-payments-hsa-fsa-receipts) on top of test prices; [physician-reviewed ordering included](source:goodlabs-billing-payments-hsa-fsa-receipts)"
    ],
    [
      "Account",
      "None; you confirm each order by an emailed link",
      "[Log in to order](source:goodlabs-order-quest-or-labcorp-tests-with-goodla); [the account is free, with no membership](source:goodlabs-faq)"
    ],
    [
      "How you order",
      "Your AI agent (Claude, ChatGPT, Claude Code, Codex, Cursor) over MCP: it finds the test, a draw time near your ZIP, quotes the total and pays",
      "[On the web, with AI chat help, then Stripe checkout](source:goodlabs-llms); [an MCP server can add tests to your cart](source:goodlabs-connect-ai), and you pay on goodlabs.com"
    ],
    [
      "Payment",
      "The agent’s wallet over MPP or x402 (3% less than card), or a Stripe card checkout page",
      "[Credit and debit cards, HSA/FSA cards, Google Pay, Apple Pay](source:goodlabs-billing-payments-hsa-fsa-receipts)"
    ],
    [
      "Labs and states",
      "Walk-in at Quest or Labcorp; every state except NY, NJ and RI; adults 18+",
      "[Quest and Labcorp outside NY/NJ, BioReference in NY/NJ](source:goodlabs-llms); [no orders for under-18s](source:goodlabs-lab-test-policies-for-minors)"
    ],
    [
      "Results",
      "To you, and to your agent as data if you agreed at consent; ApoB typically {turnaround:apob:quest} at Quest",
      "[In your Goodlabs account](source:goodlabs-how-goodlabs-works-complete-process-guid) with [a text when they arrive](source:goodlabs-how-long-do-lab-results-take); [standard tests in 2–6 business days](source:goodlabs-how-long-do-lab-results-take)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Where is Goodlabs cheaper?",
      answer:
        "Not on the tests we compared, once its lab fee is counted. Each visit adds a [$12 lab fee](source:goodlabs-billing-payments-hsa-fsa-receipts), so ordered alone [ApoB comes to $24](source:goodlabs-apolipoprotein-b), [a lipid panel $20](source:goodlabs-lipid-panel) and [HbA1c $16](source:goodlabs-hemoglobin-a1c-hba1c) at Quest, and [Lp(a) $28](source:goodlabs-lipoprotein-a) at Labcorp. Through bloodwork.sh, ApoB is {card:apob:quest}, a lipid panel {card:lipid-panel:quest} and HbA1c {card:hba1c:quest} at Quest, and Lp(a) {card:lpa:labcorp} at Labcorp. A bloodwork.sh order also charges the physician’s order and the draw once, so several tests cost less than their single prices added. Goodlabs can cost nothing at all: it offers [free testing with an eligible blood donation](source:goodlabs-faq)."
    },
    {
      id: "goodlabs-mcp",
      question: "Goodlabs has an MCP server too. What can it do?",
      answer:
        "Goodlabs runs [a user MCP server for Claude, ChatGPT, Codex, Grok or any MCP client](source:goodlabs-connect-ai), and connecting it [opens a Goodlabs sign-in](source:goodlabs-connect-ai). Through it an assistant can [search the catalog and add tests to your cart](source:goodlabs-connect-ai), [find lab slots and schedule visits](source:goodlabs-connect-ai) and [read your biomarker values and history](source:goodlabs-connect-ai). It can’t pay: [checkout for tests the agent adds always happens on goodlabs.com](source:goodlabs-connect-ai). bloodwork.sh’s server has no sign-in, and the whole order happens in the conversation: the agent quotes it, you consent by an emailed link, and the agent pays from its wallet or hands you a card checkout page."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Goodlabs doesn’t?",
      answer:
        "It lets an agent finish the order without you making an account. The agent searches the test, picks a Quest or Labcorp patient service center and draw time near your ZIP, and quotes the total. You confirm by an emailed link, which also asks whether the agent may see your results. Payment is the agent’s stablecoin wallet over MPP or x402, or a Stripe card page. If you said yes, results come back to the agent as data it can read, alongside the copy sent to you."
    },
    {
      id: "verdict",
      question: "Which should you use?",
      answer:
        "Use Goodlabs if you can test free with [an eligible blood donation](source:goodlabs-faq), if you live in NY or NJ, where it [draws through BioReference](source:goodlabs-llms), or if you want [results kept in an account](source:goodlabs-how-goodlabs-works-complete-process-guid). Use bloodwork.sh if you want your agent to order and pay for a test inside the conversation without an account, at Quest or Labcorp, and to read the results as data. For a single test, bloodwork.sh also costs less once Goodlabs’ lab fee is counted."
    },
    {
      id: "next",
      question: "How do I try bloodwork.sh?",
      answer:
        "Paste the setup prompt beside the answer at the top of this page into your agent, then ask it to “test my ApoB”. It searches the test, finds a draw time near you and quotes the total before anything is ordered. Browse what it can order on [the tests page](/tests)."
    }
  ],
  ask: "test my ApoB"
} satisfies ComparisonContent
