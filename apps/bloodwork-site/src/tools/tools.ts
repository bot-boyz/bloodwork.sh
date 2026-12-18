// The calculators' pages (/tools/<slug>): each one's entry in list.ts (its name, tests and panel prompt) and its
// tools/<slug>.md in the articles' format (guides/prose.ts `parseDoc`). Built once into everything the page, its
// JSON-LD (a WebApplication citing its sources, and the breadcrumbs) and its meta description say. `ask` is the line for
// an agent that already has bloodwork.sh: the page's twin has the function that calculates it.

import { ORIGIN } from "../../pages"
import { citedIn, parseDoc, plain } from "../guides/prose"
import { SOURCES } from "../guides/sources"
import { breadcrumbList, type Crumb, TEST_PAGES_DATA } from "../labTests/catalog"
import { type Tool, TOOLS } from "./list"

const FILES = import.meta.glob<string>("./*.md", { query: "?raw", import: "default", eager: true })

const FIELDS = ["description", "query", "updated"] as const

export const toolPage = ({ slug, name, tests: slugs, prompt, metric, inputs }: Tool) => {
  const tool = parseDoc(FILES[`./${slug}.md`], `tools/${slug}.md`, FIELDS)
  const path = `/tools/${slug}`
  const url = `${ORIGIN}${path}`

  const tests = slugs.map((test) => {
    const page = TEST_PAGES_DATA.find((candidate) => candidate.entry.slug === test)

    if (!page) throw new Error(`${slug}: no test or panel page for "${test}"`)

    return page
  })

  const sources = citedIn([{ key: "answer", kind: "p", inline: tool.answer }, ...tool.body]).map((id) => ({
    id,
    ...SOURCES[id]
  }))

  const description = plain(tool.description)

  const crumbs: ReadonlyArray<Crumb> = [{ name: "Home", path: "/" }, { name: "Calculators", path: "/tools" }, { name }]

  return {
    slug,
    path,
    url,
    markdown: `${path}.md`,
    title: `${tool.heading} | bloodwork.sh`,
    heading: tool.heading,
    name,
    description,
    query: tool.query,
    prompt,
    ask: `Help me calculate my ${metric} with the logic at ${url}.md. Use my ${inputs}, or order me a test to collect them.`,
    tests,
    updated: tool.updated,
    answer: tool.answer,
    body: tool.body,
    sources,
    crumbs,
    ld: {
      "@context": "https://schema.org",
      "@graph": [
        breadcrumbList(crumbs),
        {
          "@type": "WebApplication",
          name,
          headline: tool.heading,
          description,
          url,
          applicationCategory: "HealthApplication",
          operatingSystem: "Any",
          isAccessibleForFree: true,
          dateModified: tool.updated,
          publisher: { "@type": "Organization", name: "bloodwork.sh", url: ORIGIN },
          ...(sources.length ? { citation: sources.map((s) => s.url) } : {})
        }
      ]
    }
  }
}

export type ToolPage = ReturnType<typeof toolPage>

export const TOOL_PAGES_DATA = TOOLS.map(toolPage)
