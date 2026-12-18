import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs JustLabs",
  description:
    "JustLabs sells Quest tests and its read-only MCP server quotes and hands off a cart; bloodwork.sh costs less on the tests compared here, and its agent orders at Quest or Labcorp with no account and pays inside the conversation.",
  answer:
    "bloodwork.sh is cheaper: at JustLabs [ApoB is $16.50 plus one $18 lab & physician order fee, $34.50 all-in](source:justlabs-catalog-csv), while through bloodwork.sh it’s {card:apob:quest} at Quest today, all-in. JustLabs draws [at Quest Diagnostics only](source:justlabs-llms); bloodwork.sh offers Quest and Labcorp. JustLabs’ MCP server is [public, needs no sign-in and is read-only](source:justlabs-llms): it prices tests and finds draw sites, and [checkout happens on justlabs.health](source:justlabs-developers). bloodwork.sh’s agent places the order with no account and can pay from its own wallet. JustLabs [doesn’t take orders from NY, NJ, RI or HI](source:justlabs-developers); bloodwork.sh serves Hawaii and not the other three.",
  columns: ["bloodwork.sh", "JustLabs"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[$34.50 at Quest: $16.50 plus the $18 order fee](source:justlabs-catalog-csv)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:labcorp} at Labcorp, {card:lpa:quest} at Quest",
      "[$38.40 at Quest: $20.40 plus the $18 order fee](source:justlabs-catalog-csv)"
    ],
    [
      "Lipid panel, HbA1c and TSH",
      "Lipid panel from {card:lipid-panel:quest}, HbA1c from {card:hba1c:quest}, TSH from {card:tsh:quest}, all at Quest",
      "[Lipid panel $25.90, HbA1c $24.80, TSH $25.50](source:justlabs-catalog-csv), each with [the $18 fee](source:justlabs-faq) included"
    ],
    [
      "CMP and CBC",
      "CMP from {card:cmp:quest}, CBC from {card:cbc:quest}, both at Quest",
      "[CMP $26.50, CBC with differential $23.70](source:justlabs-catalog-csv), each with [the $18 fee](source:justlabs-faq) included"
    ],
    [
      "Five tests in one order (CBC, CMP, lipid panel, TSH, HbA1c)",
      "Less than the five single prices added, since the physician’s order and the draw are charged once per order",
      "[$52.90 all-in](source:justlabs-blood-test-price-index), in [JustLabs’ own price index](source:justlabs-blood-test-price-index)"
    ],
    [
      "Membership and fees",
      "No membership. The price includes the physician’s order and the draw, charged once per order",
      "[No membership or subscription](source:justlabs-faq); [one $18 lab & physician order fee per order, covering the Quest draw and the independent physician’s order](source:justlabs-faq)"
    ],
    [
      "Account",
      "None. You confirm each order by an emailed link",
      "A JustLabs account, where you [log in to see your results](source:justlabs-faq)"
    ],
    [
      "How you order",
      "Your AI agent, over MCP: it searches tests, finds a draw time near your ZIP, quotes the total and places the order once you confirm",
      "On the website. Their [MCP server searches tests, prices a basket with the one fee and finds Quest draw sites near a ZIP](source:justlabs-developers); [nothing it offers places an order or takes a payment](source:justlabs-developers), and the agent passes on [a link that opens the cart prefilled](source:justlabs-developers)"
    ],
    [
      "Payment",
      "The agent pays from its wallet over x402 or MPP (stablecoin, 3% less than card), or hands you the quote’s page to pay by card through Stripe",
      "[Major credit cards, debit cards and FSA/HSA cards](source:justlabs-lab-test-pricing), [through Stripe](source:justlabs-faq)"
    ],
    [
      "Labs and where they can’t sell",
      "Quest or Labcorp; not in New York, New Jersey or Rhode Island; adults 18+",
      "[Quest only, at 1,800+ patient service centers](source:justlabs-llms); [no orders from NY, NJ, RI or HI](source:justlabs-developers); [the person tested must be at least 18](source:justlabs-faq)"
    ],
    [
      "Results",
      "To you, and to your agent as data if you said yes at consent",
      "[In your JustLabs dashboard, with a PDF to download](source:justlabs-faq), [each value against its reference range and compared across testing dates](source:justlabs-how-it-works); their MCP tools take [catalogue ids, a state, a ZIP or a marker name, never lab results](source:justlabs-developers)"
    ],
    [
      "Turnaround",
      "Per test: ApoB typically {turnaround:apob:quest} at Quest",
      "[Most results in 1–3 business days after the draw](source:justlabs-faq)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is JustLabs cheaper than bloodwork.sh?",
      answer:
        "Not on the tests we compared. With [its $18 order fee](source:justlabs-faq), JustLabs charges [$34.50 for ApoB, $38.40 for Lp(a), $25.90 for a lipid panel and $24.80 for HbA1c](source:justlabs-catalog-csv). Through bloodwork.sh, ApoB is {card:apob:quest} at Quest and a lipid panel {card:lipid-panel:quest}, each with the physician’s order and the draw included."
    },
    {
      id: "math",
      question: "What does an order cost at each?",
      answer:
        "One test: ApoB is [$34.50 all-in at JustLabs](source:justlabs-catalog-csv) and from {card:apob:quest} at Quest through bloodwork.sh. One panel: a CMP is [$26.50 all-in at JustLabs](source:justlabs-catalog-csv) and from {card:cmp:quest} through bloodwork.sh. Five tests in one order (CBC, CMP, lipid panel, TSH and HbA1c) come to [$52.90 all-in at JustLabs](source:justlabs-blood-test-price-index), by the price index JustLabs [publishes as one of the providers it compares](source:justlabs-blood-test-price-index). Through bloodwork.sh those five are from {card:cbc:quest}, {card:cmp:quest}, {card:lipid-panel:quest}, {card:tsh:quest} and {card:hba1c:quest} at Quest, each ordered alone. The physician’s order and the draw are charged once per order, so the agent’s quote for all five comes to less than those prices added together, and less than JustLabs’ basket."
    },
    {
      id: "agents",
      question: "Can my agent order from JustLabs?",
      answer:
        "Your agent can shop JustLabs and send you to pay. Its MCP server [needs no sign-in](source:justlabs-llms), [renders test cards, panel comparisons and a cart in Claude and ChatGPT](source:justlabs-developers), and quotes [the same total checkout charges](source:justlabs-developers). The order itself is placed on the website: [checkout happens on justlabs.health](source:justlabs-developers). JustLabs places orders for businesses through [an authenticated partner API](source:justlabs-developers)."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that JustLabs doesn’t?",
      answer:
        "bloodwork.sh’s agent places the order. You confirm it by an emailed link, then the agent pays in the conversation from its wallet over x402 (USDC on Base) or MPP (OUSD or USDC.e on Tempo), 3% less than card. An agent without a wallet hands you the quote’s page to pay by card through Stripe, a handoff like JustLabs’ [prefilled cart](source:justlabs-developers). There’s no account. bloodwork.sh also orders at Labcorp, where JustLabs draws [at Quest only](source:justlabs-llms), and it serves Hawaii, which JustLabs [doesn’t take orders from](source:justlabs-developers). After you order, your agent can read your results as data if you agreed at consent; JustLabs’ tools [never take lab results](source:justlabs-developers)."
    },
    {
      id: "verdict",
      question: "Should you use JustLabs or bloodwork.sh?",
      answer:
        "JustLabs is the pick if you want to pay with [an FSA or HSA card](source:justlabs-lab-test-pricing) or keep [your results compared across testing dates in one account](source:justlabs-how-it-works). bloodwork.sh fits if you want a lower price at Quest, one test or several, your agent to place and pay for the order with no account, to test at Labcorp, to order from Hawaii, or to read your results as data."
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
