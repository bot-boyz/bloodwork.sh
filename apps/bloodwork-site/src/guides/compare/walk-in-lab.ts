import type { ComparisonContent } from "../compare"

export default {
  heading: "bloodwork.sh vs Walk-In Lab",
  description:
    "Walk-In Lab sells Quest and Labcorp tests on its website, with an account and a printed lab order; bloodwork.sh costs less on the tests compared here, and its agent orders with no account and pays inside the conversation.",
  answer:
    "bloodwork.sh is cheaper: at Walk-In Lab [ApoB is $65, $59 plus a $6 physician fee per order](source:walkinlab-apolipoprotein-b), while ApoB through bloodwork.sh is {card:apob:quest} at Quest today, with the physician’s order and the draw included. Both send you to a Quest or Labcorp patient service center. At Walk-In Lab you [register or log in, check out, and print the lab order to take to the lab](source:walkinlab-faq). Through bloodwork.sh your AI agent places the order with no account, can pay from its own wallet, and can read your results as data if you agree. Walk-In Lab also sells [home test kits](source:walkinlab-home).",
  columns: ["bloodwork.sh", "Walk-In Lab"],
  rows: [
    [
      "ApoB",
      "From {card:apob:quest} at Quest, {card:apob:labcorp} at Labcorp",
      "[$65 at Quest or Labcorp: $59 plus the $6 physician fee](source:walkinlab-apolipoprotein-b)"
    ],
    [
      "Lp(a)",
      "From {card:lpa:labcorp} at Labcorp, {card:lpa:quest} at Quest",
      "[$55: $49 plus the $6 physician fee](source:walkinlab-lipoprotein-a)"
    ],
    [
      "Lipid panel and CMP",
      "Lipid panel from {card:lipid-panel:quest} at Quest; CMP from {card:cmp:quest} at Quest",
      "Lipid panel [$39](source:walkinlab-lipid-panel); CMP [$36](source:walkinlab-cmp); each with [the $6 physician fee](source:walkinlab-lipid-panel) included"
    ],
    [
      "HbA1c, TSH and CBC",
      "HbA1c from {card:hba1c:quest}, TSH from {card:tsh:quest} and CBC from {card:cbc:quest}, each at Quest",
      "HbA1c [$41](source:walkinlab-hemoglobin-a1c); TSH [$41](source:walkinlab-tsh); CBC [$33](source:walkinlab-cbc); each with [the $6 physician fee](source:walkinlab-cbc) included"
    ],
    [
      "Vitamin D and total testosterone",
      "Vitamin D from {card:vitamin-d:quest} and total testosterone from {card:testosterone:quest}, both at Quest",
      "Vitamin D [$65](source:walkinlab-vitamin-d); total testosterone [$65 at Labcorp](source:walkinlab-testosterone-total); each with [the $6 physician fee](source:walkinlab-vitamin-d) included"
    ],
    [
      "Fees",
      "None on top. The price includes the physician’s order and the draw, charged once per order",
      "[A $6 physician fee per order](source:walkinlab-apolipoprotein-b), [non-refundable](source:walkinlab-faq); [nothing more to pay at the lab](source:walkinlab-faq)"
    ],
    [
      "Discounts",
      "Paying from an agent’s wallet costs 3% less than card",
      "[Sale codes such as NOV15](source:walkinlab-cmp); [it matches a lower price you find online for the same lab](source:walkinlab-faq)"
    ],
    [
      "Account",
      "None. You confirm each order by an emailed link",
      "[Register or log in at checkout](source:walkinlab-faq); [each person needs a separate account](source:walkinlab-faq)"
    ],
    [
      "How you order",
      "Your AI agent, over MCP: it searches tests, finds a draw time near your ZIP, quotes the total and places the order once you confirm",
      "On the website: [add tests to the cart, check out, then print the lab order and bring it to the lab](source:walkinlab-faq); [appointments are optional](source:walkinlab-faq)"
    ],
    [
      "Payment",
      "The agent pays from its wallet over x402 or MPP (stablecoin, 3% less than card), or hands you a Stripe card checkout page",
      "[Visa, MasterCard, Discover, American Express, Apple Pay, Google Pay, PayPal, HSA and FSA](source:walkinlab-faq); [no insurance claims filed, a receipt on request](source:walkinlab-faq)"
    ],
    [
      "Labs and where they can’t sell",
      "Quest or Labcorp; not in New York, New Jersey or Rhode Island; adults 18+",
      "[Labcorp not in NY, NJ, RI, MA or MD; Quest not in NY, NJ, RI or AZ](source:walkinlab-how-it-works); [18+](source:walkinlab-faq)"
    ],
    [
      "Results",
      "To you, and to your agent as data if you said yes at consent",
      "[Uploaded to your online account, usually within 24–48 hours of the draw](source:walkinlab-faq), where you can [view, save, print or fax them to your doctor](source:walkinlab-how-it-works)"
    ],
    [
      "Turnaround",
      "Per test: ApoB typically {turnaround:apob:quest} at Quest, a lipid panel {turnaround:lipid-panel:quest}",
      "Per test: ApoB [3–4 business days](source:walkinlab-apolipoprotein-b), a lipid panel [1–2 business days](source:walkinlab-lipid-panel)"
    ],
    [
      "At home",
      "Walk-in draws only, at a Quest or Labcorp patient service center",
      "[Home test kits](source:walkinlab-home); for kits that need a blood draw, [draw fees may apply](source:walkinlab-faq)"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Is Walk-In Lab cheaper than bloodwork.sh?",
      answer:
        "No, not on any test we compared. One test: Walk-In Lab’s ApoB is [$65 with the $6 physician fee](source:walkinlab-apolipoprotein-b), and ApoB through bloodwork.sh is {card:apob:quest} at Quest. A routine panel: with the fee, Walk-In Lab’s lipid panel is [$39](source:walkinlab-lipid-panel) and its CMP [$36](source:walkinlab-cmp), against {card:lipid-panel:quest} and {card:cmp:quest} at Quest through bloodwork.sh, with the physician’s order and the draw included."
    },
    {
      id: "several",
      question: "What does an order of several tests cost?",
      answer:
        "At Walk-In Lab, ApoB, Lp(a), a lipid panel and HbA1c in one order are [$59](source:walkinlab-apolipoprotein-b), [$49](source:walkinlab-lipoprotein-a), [$33](source:walkinlab-lipid-panel) and [$35](source:walkinlab-hemoglobin-a1c), with [a $6 physician fee per order](source:walkinlab-apolipoprotein-b). bloodwork.sh also charges the physician’s order and the draw once per order, so several tests cost less than their single prices added (ApoB from {card:apob:quest}, a lipid panel from {card:lipid-panel:quest}, HbA1c from {card:hba1c:quest} at Quest), and the agent’s quote for those four comes to less than Walk-In Lab’s order. Ask your agent for a quote to see the total for your tests."
    },
    {
      id: "different",
      question: "What does bloodwork.sh do that Walk-In Lab doesn’t?",
      answer:
        "With bloodwork.sh there’s no account to make: your agent finds the test and a draw time, you confirm by an emailed link, and the agent can pay from its wallet over x402 or MPP. Walk-In Lab’s checkout has you [register or log in](source:walkinlab-faq), and you [bring a printed lab order to the lab](source:walkinlab-faq). After you order through bloodwork.sh, your agent can read your results as data if you agreed; at Walk-In Lab they arrive [in your online account](source:walkinlab-faq)."
    },
    {
      id: "better",
      question: "When is Walk-In Lab the better choice?",
      answer:
        "When you’ve found a test cheaper elsewhere, since it [matches a lower price you find online for the same lab](source:walkinlab-faq). When you’re paying from an HSA or FSA, which [Walk-In Lab lists among its payment methods](source:walkinlab-faq). When you want a [home test kit](source:walkinlab-home) rather than a walk-in draw. And when you want time to get to the lab, since its [lab orders are valid for six months](source:walkinlab-faq)."
    },
    {
      id: "verdict",
      question: "Should you use Walk-In Lab or bloodwork.sh?",
      answer:
        "For HSA or FSA payment, a home kit or a price match, Walk-In Lab is the better buy. bloodwork.sh fits if you want a lower price on the tests compared here, your agent to order with no account, pay over x402 or MPP, and read your results as data."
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
