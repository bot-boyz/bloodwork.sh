import { CATALOG } from "../../labTests/catalog"
import type { ComparisonContent } from "../compare"
import { lowest } from "../prose"

// The text below states these facts of today's catalog.json in words; a sync that changes one fails the build here.
const apob = CATALOG.tests.apob!

const versions = (lab: "quest" | "labcorp") => apob[lab].map((version) => version.name).join(", ")

const low = (version: (typeof apob.quest)[number]) => Math.min(...version.prices.map((price) => price.card_cents))

const cardioIq = apob.quest.find((version) => version.name.startsWith("Cardio IQ"))

if (
  versions("quest") !== "Apolipoprotein B, Cardio IQ Apolipoprotein B" ||
  versions("labcorp") !== "Apolipoprotein B" ||
  ![...apob.quest, ...apob.labcorp].every((v) => v.reports.length === 1 && v.reports[0]!.loinc === "1884-6") ||
  new Set(apob.quest.map(low)).size !== 1 ||
  cardioIq?.turnaround_days.typical !== null ||
  lowest("apob", "quest", "card_cents") >= lowest("apob", "labcorp", "card_cents")
)
  throw new Error("compare/quest-vs-labcorp-apob: catalog.json's ApoB has changed; update the page's words")

export default {
  heading: "Quest or Labcorp for an ApoB test",
  description:
    "Ordering an ApoB test through bloodwork.sh at Quest or at Labcorp: each lab’s test codes, card and wallet price, turnaround, patient service centers and what the result reports.",
  answer:
    "Through bloodwork.sh, ApoB at Quest is from {card:apob:quest} by card and at Labcorp {card:apob:labcorp}, today. Both labs report Apolipoprotein B under the same LOINC code, 1884-6, in mg/dL, and both have more than 2,000 patient service centers ([Quest](source:quest-labcorp-home), [Labcorp](source:quest-labcorp-global-reach)). So price and the nearest center with a draw time that suits you decide it.",
  columns: ["Quest", "Labcorp"],
  rows: [
    ["Test codes", "{codes:apob:quest}", "{codes:apob:labcorp}"],
    ["Versions", "Two: Apolipoprotein B and Cardio IQ Apolipoprotein B", "One: Apolipoprotein B"],
    ["Card price", "From {card:apob:quest}", "{card:apob:labcorp}"],
    ["From an agent wallet", "From {wallet:apob:quest}", "{wallet:apob:labcorp}"],
    ["Typical turnaround", "{turnaround:apob:quest}", "{turnaround:apob:labcorp}"],
    ["What it reports", "Apolipoprotein B (LOINC 1884-6), in mg/dL", "Apolipoprotein B (LOINC 1884-6), in mg/dL"],
    [
      "Patient service centers",
      "[More than 2,000](source:quest-labcorp-home)",
      "[More than 2,200](source:quest-labcorp-global-reach); Labcorp OnDemand counts [over 2,000, plus over 400 Labcorp at Walgreens locations](source:quest-labcorp-home-2)"
    ],
    [
      "Included in the price",
      "The physician’s order and the walk-in draw",
      "The physician’s order and the walk-in draw"
    ]
  ],
  questions: [
    {
      id: "cheaper",
      question: "Which lab is cheaper for ApoB?",
      answer:
        "At today’s prices, Quest: from {card:apob:quest} by card or {wallet:apob:quest} from an agent wallet, against {card:apob:labcorp} by card or {wallet:apob:labcorp} from a wallet at Labcorp. Quest’s two versions, Apolipoprotein B and Cardio IQ Apolipoprotein B, cost the same. Prices change, so your agent’s quote is the price you pay."
    },
    {
      id: "same-result",
      question: "Do Quest and Labcorp report ApoB the same way?",
      answer:
        "In our catalog, every version at both labs reports one result, Apolipoprotein B, under LOINC 1884-6 in mg/dL. The turnaround shown for Quest is its plain Apolipoprotein B test; Junction’s catalog gives none for the Cardio IQ version. For what ApoB measures, see the [ApoB test page](/tests/apob)."
    },
    {
      id: "centers",
      question: "Which lab has more patient service centers?",
      answer:
        "Labcorp says it has [more than 2,200](source:quest-labcorp-global-reach) and Quest [more than 2,000](source:quest-labcorp-home). Labcorp OnDemand gives a different count, [over 2,000 plus over 400 Labcorp at Walgreens locations](source:quest-labcorp-home-2). Either way both are nationwide, and what matters is the nearest one: your agent finds draw times near your ZIP at either lab."
    },
    {
      id: "verdict",
      question: "Should you order ApoB at Quest or Labcorp?",
      answer:
        "Both report the same LOINC-coded result in the same unit, and both include the physician’s order and the draw in the price, so pick the one with the lower quote and a center near you. Today that quote is lower at Quest."
    },
    {
      id: "next",
      question: "How do I order ApoB at either lab?",
      answer:
        "Paste the setup prompt beside this answer into your agent (Claude, ChatGPT, Claude Code, Codex or Cursor), then ask it to “test my ApoB” and say which lab you prefer, or ask it to compare both. It quotes the total and a draw time near you before anything is ordered."
    }
  ],
  ask: "test my ApoB"
} satisfies ComparisonContent
