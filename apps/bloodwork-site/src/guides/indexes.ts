// The comparisons', the articles' and the calculators' indexes (/compare, /guides, /tools): each page's heading, linked, with its description.

import { ORIGIN } from "../../pages"
import { breadcrumbList, type Crumb } from "../labTests/catalog"
import { TOOL_PAGES_DATA } from "../tools/tools"
import { ARTICLE_PAGES_DATA } from "./articles"
import { COMPARISON_PAGES_DATA } from "./compare"

const INDEXES = {
  compare: {
    name: "Comparisons",
    heading: "bloodwork.sh compared with other ways to buy a blood test",
    description:
      "bloodwork.sh side by side with Goodlabs, Quest Health, Labcorp OnDemand, Function, Picardo and TestWell, and Quest against Labcorp for ApoB: prices with their sources, where each is cheaper, and a verdict.",
    answer:
      "Each comparison puts bloodwork.sh beside one other way to buy a blood test without your own doctor: what it costs, how you order and pay, and what you get back. Every fact about the other service links to the page we read it on, with the date, and each one says where the other service is cheaper.",
    pages: COMPARISON_PAGES_DATA
  },
  guides: {
    name: "Guides",
    heading: "Guides to ordering blood tests with an AI agent",
    description:
      "How to order a blood test with Claude or ChatGPT, what ApoB, Lp(a) and a full panel cost at Quest and Labcorp, ordering without a doctor's visit, retesting, and paying from an agent wallet.",
    answer:
      "Short guides to ordering a blood test through an AI agent: setting it up in Claude or ChatGPT, what common tests cost at Quest and Labcorp, where you can and can't order your own tests, and how an agent pays.",
    pages: ARTICLE_PAGES_DATA
  },
  tools: {
    name: "Calculators",
    heading: "Blood test calculators",
    description:
      "Free calculators for scores worked out from blood test results: HOMA-IR, PhenoAge (biological age), FIB-4 and LDL with cholesterol ratios, each with its formula, a script an agent can run, its sources and the tests that measure its inputs.",
    answer:
      "Each calculator works out a score from blood test results you already have, in your browser: insulin resistance (HOMA-IR), biological age (PhenoAge), liver fibrosis (FIB-4), and LDL with the cholesterol ratios. Each page shows the formula and its source, a JavaScript version an agent can run on your results, and the tests that measure its inputs, which your agent can order together through bloodwork.sh.",
    pages: TOOL_PAGES_DATA
  }
} as const

export const indexPage = (kind: keyof typeof INDEXES) => {
  const index = INDEXES[kind]
  const path = `/${kind}`
  const crumbs: ReadonlyArray<Crumb> = [{ name: "Home", path: "/" }, { name: index.name }]

  return {
    kind,
    path,
    url: `${ORIGIN}${path}`,
    markdown: `${path}.md`,
    title: `${index.heading} | bloodwork.sh`,
    heading: index.heading,
    description: index.description,
    answer: index.answer,
    items: index.pages.map((page) => ({ path: page.path, heading: page.heading, description: page.description })),
    crumbs,
    ld: {
      "@context": "https://schema.org",
      "@graph": [
        breadcrumbList(crumbs),
        {
          "@type": "ItemList",
          name: index.heading,
          itemListElement: index.pages.map((page, position) => ({
            "@type": "ListItem",
            position: position + 1,
            name: page.heading,
            url: page.url
          }))
        }
      ]
    }
  }
}

export type GuideIndexPage = ReturnType<typeof indexPage>

export const GUIDE_INDEX_PAGES_DATA = [indexPage("compare"), indexPage("guides")]

/** The calculators' index (/tools), whose page is tools/ToolsIndex.tsx's cards. */
export const TOOLS_INDEX_PAGE_DATA = indexPage("tools")
