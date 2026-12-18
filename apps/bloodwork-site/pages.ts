// The site's public pages and agent files: the one list the routes' heads, the markdown twins, llms.txt, the sitemap,
// prerendering (vite.config.ts), negotiate.ts and the e2e all read. A page not listed here is never exposed to agents
// (the Worker's /q/<id> quote pages are never listed). Pure data, so the Worker imports it.

import { ARTICLES, COMPARISONS } from "./src/guides/list.ts"
import { ENTRIES, type Hub, HUBS, pathOf } from "./src/labTests/list.ts"
import type { Lab } from "./src/labTests/snapshot.ts"
import { TOOLS } from "./src/tools/list.ts"

export { ORIGIN } from "./src/content.ts"

export type Page = {
  /** The URL path people visit. */
  readonly path: string
  /** Its markdown twin's path. */
  readonly markdown: string
}

const page = (path: string): Page => ({ path, markdown: `${path === "/" ? "/index" : path}.md` })

export const PAGES: ReadonlyArray<Page> = [page("/")]

/** Who runs bloodwork.sh, as questions (src/about.md). llms.txt lists it with the homepage. */
export const ABOUT_PAGE: Page = page("/about")

/** Each lab's page: every test and panel bloodwork.sh orders there, with its codes and price. */
export const LAB_PAGES: ReadonlyArray<Page & { readonly lab: Lab }> = (["quest", "labcorp"] as const).map((lab) => ({
  ...page(`/labs/${lab}`),
  lab
}))

/** Each hub (/tests/<hub>): the tests and panels a lab catalog files under it, with their prices. */
export const HUB_PAGES: ReadonlyArray<Page & { readonly hub: Hub }> = HUBS.map(({ slug }) => ({
  ...page(`/tests/${slug}`),
  hub: slug
}))

/** Every lab version's price, with each state's in the CSV (PRICING_CSV). */
export const PRICING_PAGE = page("/pricing")

/** Every (test or panel, lab version, state) price as CSV (ai/files.tsx): a file, so no twin and in no page list. */
export const PRICING_CSV = "/pricing.csv"

/**
 * The AI Catalog (ai/files.tsx, prerendered to a file): domain-level discovery's pointer to the MCP Server Card,
 * which apps/bloodwork serves at its MCP URL + /server-card (src/serverCard.ts).
 */
export const AI_CATALOG = "/.well-known/ai-catalog.json"

/**
 * The blood tests' and panels' pages, their indexes, the hubs, the lab pages and the price page (src/labTests/: /tests,
 * /panels, /tests/<hub>, /labs/<lab>, /pricing and one per entry in its list.ts). llms.txt lists them in their own section.
 */
export const CATALOG_PAGES: ReadonlyArray<Page> = [
  page("/tests"),
  page("/panels"),
  ...HUB_PAGES,
  ...LAB_PAGES,
  PRICING_PAGE,
  ...ENTRIES.map((entry) => page(pathOf(entry)))
]

/** Each comparison (src/guides/compare/<slug>.ts): bloodwork.sh beside another service, or Quest beside Labcorp. */
export const COMPARISON_PAGES: ReadonlyArray<Page> = COMPARISONS.map((slug) => page(`/compare/${slug}`))

/** Each article (src/guides/articles/<slug>.md), written for one search query. */
export const ARTICLE_PAGES: ReadonlyArray<Page> = ARTICLES.map((slug) => page(`/guides/${slug}`))

/**
 * The comparisons and the articles, with their indexes (/compare, /guides). Like the catalog pages, llms.txt lists them
 * in their own sections.
 */
export const GUIDE_PAGES: ReadonlyArray<Page> = [
  page("/compare"),
  ...COMPARISON_PAGES,
  page("/guides"),
  ...ARTICLE_PAGES
]

/** Each calculator (src/tools/<slug>.md): one computed from blood test results, with the panel that measures them. */
export const TOOL_PAGES: ReadonlyArray<Page> = TOOLS.map(({ slug }) => page(`/tools/${slug}`))

/** The calculators' index (/tools), listed with them in llms.txt's Calculators section. */
export const TOOLS_INDEX: Page = page("/tools")

export const PUBLIC_PAGES: ReadonlyArray<Page> = [
  ...PAGES,
  ABOUT_PAGE,
  ...CATALOG_PAGES,
  ...GUIDE_PAGES,
  TOOLS_INDEX,
  ...TOOL_PAGES
]

/** The agent files (src/routes/*.ts server routes, from ai/files.tsx). */
export const AGENT_FILES = ["/llms.txt", "/llms-full.txt", "/ai.txt", "/robots.txt"]

/** Everything the build prerenders into static files: each page, its twin, the agent files and the CSV. */
export const PRERENDERED = [
  ...PUBLIC_PAGES.flatMap((listed) => [listed.path, listed.markdown]),
  ...AGENT_FILES,
  PRICING_CSV,
  AI_CATALOG
]

/**
 * The paths the Worker answers before its assets: `/` (the MCP host's root reaches it, and the homepage gets its Accept
 * negotiation), the about, test, panel, hub, lab, price, comparison, article and calculator pages and the indexes (the same
 * negotiation), the markdown twins (so they carry their noindex, canonical and token headers), and the agent files and
 * the CSV (so they carry the Worker's noindex). Every other path is the asset when there is one (fonts, scripts, the
 * AI Catalog), else the Worker (quotes, webhooks, which have no asset).
 */
export const WORKER_FIRST = [
  "/",
  "/about",
  "/tests",
  "/tests/*",
  "/panels",
  "/panels/*",
  "/labs/*",
  "/pricing",
  "/compare",
  "/compare/*",
  "/guides",
  "/guides/*",
  "/tools",
  "/tools/*",
  "/*.md",
  ...AGENT_FILES,
  PRICING_CSV
] as const
