// A comparison's page (/compare/<slug>): its content (compare/<slug>.ts) built into every sentence the page, its
// JSON-LD and its meta description state, once, so they can't disagree. The matrix's competitor cells cite their
// sources (prose.ts refuses an uncited price), our prices come from catalog.json through tokens, and every comparison
// answers where the other side is cheaper, a verdict and a next step, then who can order.

import { ORIGIN } from "../../pages"
import { breadcrumbList, type Crumb, faqPage, type Question, WHO } from "../labTests/catalog"
import functionHealth from "./compare/function-health"
import goodlabs from "./compare/goodlabs"
import justLabs from "./compare/just-labs"
import labcorpOndemand from "./compare/labcorp-ondemand"
import picardo from "./compare/picardo"
import questHealth from "./compare/quest-health"
import questVsLabcorpApob from "./compare/quest-vs-labcorp-apob"
import testwell from "./compare/testwell"
import ultaLabTests from "./compare/ulta-lab-tests"
import walkInLab from "./compare/walk-in-lab"
import { COMPARISONS, type ComparisonSlug } from "./list"
import { citedIn, inline, plain } from "./prose"
import { SOURCES } from "./sources"

/** A comparison as written: every text is prose.ts's inline markdown (tokens, links, `source:` citations). */
export type ComparisonContent = {
  /** The H1, plain: "bloodwork.sh vs Goodlabs". */
  readonly heading: string
  /** The meta description and the index's line. */
  readonly description: string
  /** The first paragraph: the comparison in brief. */
  readonly answer: string
  /** The matrix's two columns. */
  readonly columns: readonly [string, string]
  /** The matrix: a row's label, then a cell per column. */
  readonly rows: ReadonlyArray<readonly [string, string, string]>
  /** Each a heading and its one-paragraph answer: `cheaper`, `verdict` and `next` among them. */
  readonly questions: ReadonlyArray<Question>
  /** What the person asks their agent. */
  readonly ask: string
}

const CONTENT: Record<ComparisonSlug, ComparisonContent> = {
  goodlabs,
  "quest-health": questHealth,
  "labcorp-ondemand": labcorpOndemand,
  "function-health": functionHealth,
  picardo,
  testwell,
  "just-labs": justLabs,
  "walk-in-lab": walkInLab,
  "ulta-lab-tests": ultaLabTests,
  "quest-vs-labcorp-apob": questVsLabcorpApob
}

const REQUIRED = ["cheaper", "verdict", "next"] as const

const WHO_QUESTION: Question = { id: "who", question: "Who can order through bloodwork.sh?", answer: WHO }

// `cited` is every source the matrix and the answers cite, with the latest day we read one.
export const comparisonPage = (slug: ComparisonSlug) => {
  const content = CONTENT[slug]

  for (const id of REQUIRED)
    if (!content.questions.some((q) => q.id === id)) throw new Error(`compare/${slug}: no "${id}" question`)

  const path = `/compare/${slug}`
  const questions = [...content.questions, WHO_QUESTION]
  const rows = content.rows.map(([label, ...cells]) => ({ label, cells: cells.map(inline) }))
  const answered = questions.map((q) => ({ ...q, inline: inline(q.answer), answer: plain(q.answer) }))

  const cited = citedIn([
    { key: "answer", kind: "p", inline: inline(content.answer) },
    ...rows.map((row) => ({ key: row.label, kind: "p" as const, inline: row.cells.flat() })),
    ...answered.map((q) => ({ key: q.id, kind: "p" as const, inline: q.inline }))
  ])

  const sources = cited.map((id) => ({ id, ...SOURCES[id] }))

  const checked = sources
    .map((s) => s.checked)
    .sort()
    .at(-1)

  const crumbs: ReadonlyArray<Crumb> = [
    { name: "Home", path: "/" },
    { name: "Comparisons", path: "/compare" },
    { name: content.heading }
  ]

  const faq = answered.map(({ id, question, answer }) => ({ id, question, answer }))

  return {
    slug,
    path,
    url: `${ORIGIN}${path}`,
    markdown: `${path}.md`,
    title: `${content.heading} | bloodwork.sh`,
    heading: content.heading,
    description: plain(content.description),
    answer: inline(content.answer),
    columns: content.columns,
    rows,
    questions: answered,
    sources,
    checked,
    ask: content.ask,
    crumbs,
    ld: { "@context": "https://schema.org", "@graph": [breadcrumbList(crumbs), faqPage(faq)] }
  }
}

export type ComparisonPage = ReturnType<typeof comparisonPage>

export const COMPARISON_PAGES_DATA = COMPARISONS.map(comparisonPage)
