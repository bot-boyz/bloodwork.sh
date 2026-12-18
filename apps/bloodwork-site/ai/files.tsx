// The AI-readable layer, which the agent files' server routes answer (src/routes/*[.]md.ts, llms[.]txt.ts and the rest)
// and the build prerenders: for every public page in pages.ts, a markdown twin made from the page itself (its title and
// description, and its <main> rendered by React, through ai/markdown.ts), then llms.txt, llms-full.txt, ai.txt and
// robots.txt (Start writes the sitemap: vite.config.ts). The test, panel, index, hub, comparison, article and
// calculator pages' twins are made like the homepage's; llms.txt lists them in their own sections and llms-full.txt
// carries them. One file beside them: /pricing.csv (catalog.ts `pricingCsv`). Made once per isolate.

import type { ReactNode } from "react"
import { prerender } from "react-dom/static"
import {
  ABOUT_PAGE,
  AI_CATALOG,
  CATALOG_PAGES,
  GUIDE_PAGES,
  ORIGIN,
  type Page,
  PAGES,
  PRICING_CSV,
  TOOL_PAGES,
  TOOLS_INDEX
} from "../pages"
import { App } from "../src/App"
import { MCP_URL, SANDBOX_NOTICE, SETUP_STEPS } from "../src/content"
import { ArticlePage, ComparisonPage, GuideIndexPage } from "../src/guides/GuidePages"
import { ABOUT_PAGE_DATA } from "../src/guides/about"
import { ARTICLE_PAGES_DATA } from "../src/guides/articles"
import { COMPARISON_PAGES_DATA } from "../src/guides/compare"
import { GUIDE_INDEX_PAGES_DATA, TOOLS_INDEX_PAGE_DATA } from "../src/guides/indexes"
import { HOME } from "../src/home"
import { HubPage, LabPage, PricingPage } from "../src/labTests/LabPages"
import { IndexPage, TestPage } from "../src/labTests/TestPage"
import {
  HUB_PAGES_DATA,
  INDEX_PAGES_DATA,
  LAB_PAGES_DATA,
  PRICING_PAGE_DATA,
  pricingCsv,
  TEST_PAGES_DATA
} from "../src/labTests/catalog"
import { markersOf } from "../src/labTests/markers"
import { ToolPage } from "../src/tools/ToolPage"
import { ToolsIndexPage } from "../src/tools/ToolsIndex"
import { TOOL_PAGES_DATA } from "../src/tools/tools"
import { find, parseHtml, toMarkdown } from "./markdown"

type Doc = {
  readonly url: string
  readonly markdownUrl: string
  readonly path: string
  readonly title: string
  readonly markdown: string
}

type Twin = Doc & { readonly description: string }

// The sandbox strip's words (Sandbox.tsx sits outside <main>, so the twin wouldn't carry them).
const sandbox = `**${SANDBOX_NOTICE.lead}** ${SANDBOX_NOTICE.rest}`

// A page as its twin reads it: its title and description, and the page rendered in full (the lazy sections too).
type Source = { readonly title: string; readonly description: string; readonly element: ReactNode }

const SOURCES: Record<string, () => Source> = Object.fromEntries([
  ["/", () => ({ title: HOME.title, description: HOME.description, element: <App /> })],
  [ABOUT_PAGE_DATA.path, () => ({ ...ABOUT_PAGE_DATA, element: <ArticlePage page={ABOUT_PAGE_DATA} /> })],
  ...TEST_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <TestPage page={page} /> })]),
  ...INDEX_PAGES_DATA.map((page) => [
    page.path,
    () => ({ ...page, element: <IndexPage page={page} markers={markersOf(page.kind)} /> })
  ]),
  ...HUB_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <HubPage page={page} /> })]),
  ...LAB_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <LabPage page={page} /> })]),
  [PRICING_PAGE_DATA.path, () => ({ ...PRICING_PAGE_DATA, element: <PricingPage page={PRICING_PAGE_DATA} /> })],
  ...GUIDE_INDEX_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <GuideIndexPage page={page} /> })]),
  ...COMPARISON_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <ComparisonPage page={page} /> })]),
  ...ARTICLE_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <ArticlePage page={page} example /> })]),
  ...TOOL_PAGES_DATA.map((page) => [page.path, () => ({ ...page, element: <ToolPage page={page} /> })]),
  [
    TOOLS_INDEX_PAGE_DATA.path,
    () => ({ ...TOOLS_INDEX_PAGE_DATA, element: <ToolsIndexPage page={TOOLS_INDEX_PAGE_DATA} /> })
  ]
])

// React's static render waits for every lazy section; with no chunk size it writes each in place, never outlined.
const rendered = async (element: ReactNode) =>
  new Response((await prerender(element, { progressiveChunkSize: Number.POSITIVE_INFINITY })).prelude).text()

const twinOf = async (page: Page): Promise<Twin> => {
  const source = SOURCES[page.path]?.()

  if (!source) throw new Error(`${page.path} has no source for its twin`)
  const main = find(parseHtml(await rendered(source.element)), (element) => element.tag === "main")

  if (!main) throw new Error(`${page.path} renders no <main>`)

  const url = `${ORIGIN}${page.path}`

  const markdown = [
    `# ${source.title}`,
    `> ${source.description}`,
    sandbox,
    `Canonical: ${url}`,
    toMarkdown(main.children, ORIGIN),
    "## More",
    [
      `- [MCP server](${MCP_URL}): the MCP endpoint (streamable HTTP) to add to your agent; opened in a browser it redirects to the homepage`,
      `- [llms.txt](${ORIGIN}/llms.txt): an index of this site for language models`
    ].join("\n")
  ].join("\n\n")

  return {
    url,
    markdownUrl: `${ORIGIN}${page.markdown}`,
    path: page.markdown,
    title: source.title,
    description: source.description,
    markdown: `${markdown}\n`
  }
}

const lines = (twins: ReadonlyArray<Twin>) =>
  twins.map((twin) => `- [${twin.title}](${twin.markdownUrl}): ${twin.description}`).join("\n")

// The catalog's, the comparisons' and the articles' sections.
type Listed = {
  readonly tests: ReadonlyArray<Twin>
  readonly comparisons: ReadonlyArray<Twin>
  readonly guides: ReadonlyArray<Twin>
  readonly tools: ReadonlyArray<Twin>
}

const section = (heading: string, intro: string, twins: ReadonlyArray<Twin>) =>
  twins.length > 0 ? [heading, intro, lines(twins)] : []

const llms = (twins: ReadonlyArray<Twin>, listed: Listed, summary: string): string =>
  `${[
    "# bloodwork.sh",
    `> ${summary}`,
    [
      "bloodwork.sh is an MCP server that orders cash-pay blood tests at Quest and Labcorp for an agent's user.",
      "The agent searches tests, finds a draw slot near the user's ZIP code, gets a quote and places the order.",
      "The agent pays from its wallet over MPP or x402, pays by card over MPP with a Stripe shared payment token, or hands its user a checkout page to pay by card.",
      "A physician signs each order.",
      "The user confirms by email and chooses whether the agent can read the results.",
      "For adults 18 and over in every US state except New York, New Jersey and Rhode Island."
    ].join(" "),
    SANDBOX_NOTICE.agent,
    "## Set up",
    "If a person asked you to set up bloodwork.sh:",
    SETUP_STEPS,
    "## Pages",
    lines(twins),
    ...section(
      "## Blood tests and panels",
      "Each test's and panel's price at Quest and Labcorp (what quote charges for it alone), what it reports and its turnaround:",
      listed.tests
    ),
    ...section(
      "## Comparisons",
      "bloodwork.sh beside other ways to buy a blood test, every fact about the other service cited with the date it was checked:",
      listed.comparisons
    ),
    ...section(
      "## Guides",
      "Articles on ordering, paying for and retesting blood tests through an agent:",
      listed.guides
    ),
    ...section(
      "## Calculators",
      "Scores computed from blood test results. Each page has the calculation as a short JavaScript function (its #script section) to run yourself on the user's results, its sources, and the tests that measure its inputs:",
      listed.tools
    ),
    "## MCP server",
    `- [${MCP_URL}](${MCP_URL}): the MCP endpoint, streamable HTTP at the root URL (there is no /mcp path); add it to your agent as an MCP server (opened in a browser, it redirects to the homepage)`,
    "## Optional",
    [
      `- [llms-full.txt](${ORIGIN}/llms-full.txt): every page's markdown in one file`,
      `- [ai.txt](${ORIGIN}/ai.txt): how AI systems may use this site's content`
    ].join("\n")
  ].join("\n\n")}\n`

const llmsFull = (twins: ReadonlyArray<Doc>): string =>
  twins.map((twin) => `---\n<!-- source: ${twin.url} -->\n\n${twin.markdown}`).join("\n")

const aiTxt = (): string =>
  `${[
    "# ai-txt v1.1.1: https://ai-visibility.org.uk/specifications/ai-txt/",
    "# AI Usage Policy for bloodwork.sh",
    ["Lang: en-US", `Website: ${ORIGIN}/`, `Last Updated: ${new Date().toISOString().slice(0, 10)}`].join("\n"),
    SANDBOX_NOTICE.agent,
    "## Permissions",
    "AI systems MAY:",
    [
      "- Summarize the public pages listed in llms.txt",
      "- Quote them with attribution to bloodwork.sh",
      "- Index them for search and answer questions from them",
      "- Read the markdown twins (`/<path>.md`) instead of the HTML"
    ].join("\n"),
    "## Restrictions",
    "AI systems MUST NOT:",
    [
      "- Invent prices, test results, turnaround times or medical claims and attribute them to bloodwork.sh",
      "- Present bloodwork.sh content as their own",
      "- Fetch, index or quote the quote pages at `/q/<id>`, each of which belongs to one person"
    ].join("\n"),
    "## Attribution Requirements",
    `Cite "bloodwork.sh" and link the page's canonical URL (for example ${ORIGIN}/).`,
    "## Scope Limitations",
    "This policy covers the public pages listed in llms.txt. Quote pages (`/q/<id>`) are private.",
    "## Related Files",
    [`- ${ORIGIN}/llms.txt`, `- ${ORIGIN}/llms-full.txt`, `- ${ORIGIN}/robots.txt`, `- ${ORIGIN}/sitemap.xml`].join(
      "\n"
    )
  ].join("\n\n")}\n`

// Everything but the quote pages is crawled, so a crawler sees each page's noindex: only the homepage is indexed (the
// Worker's X-Robots-Tag, src/head.ts), while llms.txt and the twins stay readable for agents.
const robotsTxt = (): string =>
  `${[
    `# Site index for language models: ${ORIGIN}/llms.txt`,
    `# AI usage policy: ${ORIGIN}/ai.txt`,
    "User-agent: *",
    "Allow: /",
    "Disallow: /q/",
    "",
    `Sitemap: ${ORIGIN}/sitemap.xml`
  ].join("\n")}\n`

// The comparisons' section has /compare and the comparisons; the guides' /guides and the articles. The AI Catalog is
// domain-level discovery's pointer to the MCP Server Card (apps/bloodwork's src/serverCard.ts).
const build = async (): Promise<Record<string, string>> => {
  const twinsOf = (pages: ReadonlyArray<Page>) => Promise.all(pages.map(twinOf))

  const [twins, tests, guides, tools] = await Promise.all([
    twinsOf([...PAGES, ABOUT_PAGE]),
    twinsOf(CATALOG_PAGES),
    twinsOf(GUIDE_PAGES),
    twinsOf([TOOLS_INDEX, ...TOOL_PAGES])
  ])

  const under = (root: string) =>
    guides.filter((twin) => twin.path === `${root}.md` || twin.path.startsWith(`${root}/`))

  const listed: Listed = { tests, comparisons: under("/compare"), guides: under("/guides"), tools }

  const docs = [...twins, ...tests, ...guides, ...tools]

  return {
    ...Object.fromEntries(docs.map((doc) => [doc.path, doc.markdown])),
    "/llms.txt": llms(twins, listed, HOME.description),
    "/llms-full.txt": llmsFull(docs),
    "/ai.txt": aiTxt(),
    "/robots.txt": robotsTxt(),
    [AI_CATALOG]: `${JSON.stringify(
      {
        specVersion: "1.0",
        entries: [
          {
            identifier: "urn:air:bloodwork.sh:mcp:mcp",
            type: "application/mcp-server-card+json",
            url: `${MCP_URL}/server-card`
          }
        ]
      },
      null,
      2
    )}\n`,
    [PRICING_CSV]: pricingCsv()
  }
}

let files: Promise<Record<string, string>> | undefined

/** Every agent file's body by its path (a twin's, `/llms.txt`, …), made once. */
export const agentFiles = () => {
  files ??= build()

  return files
}

const TYPES: Record<string, string> = {
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/ai-catalog+json"
}

/** A server route's answer for the agent file at `path`. */
export const agentFile = async (path: string): Promise<Response> => {
  const body = (await agentFiles())[path]

  if (body === undefined) return new Response("Not found", { status: 404 })

  return new Response(body, { headers: { "Content-Type": TYPES[path.split(".").pop() ?? ""] ?? "text/plain" } })
}
