// The calculators (/tools/<slug>): pure data, so pages.ts (and through it the Worker) and the e2e can import it. Each
// one's text is tools/<slug>.md, its arithmetic calc.ts and its form ToolPage.tsx. `tests` are the catalog entries
// (list.ts slugs, each with its own page) its inputs come from, and `prompt` the line that orders them together.
// `metric` and `inputs` make the line for an agent that already has bloodwork.sh (tools.ts `ask`).

export const TOOLS = [
  {
    slug: "homa-ir-calculator",
    name: "HOMA-IR calculator",
    tests: ["glucose", "fasting-insulin"],
    metric: "HOMA-IR",
    inputs: "fasting glucose and fasting insulin results",
    prompt:
      "Order me a fasting glucose and a fasting insulin test together on bloodwork.sh, one draw at a Quest or Labcorp near my ZIP, so I can work out my HOMA-IR."
  },
  {
    slug: "phenoage-calculator",
    name: "PhenoAge calculator",
    tests: ["cmp", "cbc", "hs-crp"],
    metric: "PhenoAge",
    inputs: "age and my CMP, CBC and hs-CRP results",
    prompt:
      "Order me a CMP, a CBC with differential and an hs-CRP test together on bloodwork.sh, one draw at a Quest or Labcorp near my ZIP, so I can work out my PhenoAge."
  },
  {
    slug: "fib-4-calculator",
    name: "FIB-4 calculator",
    tests: ["cmp", "cbc"],
    metric: "FIB-4",
    inputs: "age and my AST, ALT and platelet count results",
    prompt:
      "Order me a CMP and a CBC together on bloodwork.sh, one draw at a Quest or Labcorp near my ZIP, so I can work out my FIB-4."
  },
  {
    slug: "ldl-calculator",
    name: "LDL calculator",
    tests: ["lipid-panel"],
    metric: "LDL and cholesterol ratios",
    inputs: "total cholesterol, HDL and triglyceride results",
    prompt:
      "Order me a lipid panel on bloodwork.sh at a Quest or Labcorp near my ZIP, so I can work out my LDL and cholesterol ratios."
  }
] as const

export type Tool = (typeof TOOLS)[number]

export type ToolSlug = Tool["slug"]
