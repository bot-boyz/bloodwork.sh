// The articles (/guides/<slug>): each articles/<slug>.md, a few header lines between `---` (description, the one
// search query it's written for, what to ask the agent, the day it was last updated), then `# ` its title, its first
// paragraph the answer, and the rest in prose.ts's markdown. Built once into everything the page, its JSON-LD (an
// Article citing its sources, and the breadcrumbs) and its meta description say.

import { ORIGIN } from "../../pages"
import { breadcrumbList, type Crumb } from "../labTests/catalog"
import { ARTICLES, type ArticleSlug } from "./list"
import { citedIn, parseDoc, plain } from "./prose"
import { SOURCES } from "./sources"

const FILES = import.meta.glob<string>("./articles/*.md", { query: "?raw", import: "default", eager: true })

const FIELDS = ["description", "query", "ask", "updated"] as const

const parse = (slug: ArticleSlug) => parseDoc(FILES[`./articles/${slug}.md`], `articles/${slug}.md`, FIELDS)

export const articlePage = (slug: ArticleSlug) => {
  const article = parse(slug)
  const path = `/guides/${slug}`
  const url = `${ORIGIN}${path}`

  const sources = citedIn([{ key: "answer", kind: "p", inline: article.answer }, ...article.body]).map((id) => ({
    id,
    ...SOURCES[id]
  }))

  const description = plain(article.description)

  const crumbs: ReadonlyArray<Crumb> = [
    { name: "Home", path: "/" },
    { name: "Guides", path: "/guides" },
    { name: article.heading }
  ]

  return {
    slug,
    path,
    url,
    markdown: `${path}.md`,
    title: `${article.heading} | bloodwork.sh`,
    heading: article.heading,
    description,
    query: article.query,
    ask: article.ask,
    updated: article.updated,
    answer: article.answer,
    body: article.body,
    sources,
    crumbs,
    ld: {
      "@context": "https://schema.org",
      "@graph": [
        breadcrumbList(crumbs),
        {
          "@type": "Article",
          headline: article.heading,
          description,
          url,
          mainEntityOfPage: url,
          datePublished: article.updated,
          dateModified: article.updated,
          author: { "@type": "Organization", name: "bloodwork.sh", url: ORIGIN },
          publisher: { "@type": "Organization", name: "bloodwork.sh", url: ORIGIN },
          ...(sources.length ? { citation: sources.map((s) => s.url) } : {})
        }
      ]
    }
  }
}

export type ArticlePage = ReturnType<typeof articlePage>

export const ARTICLE_PAGES_DATA = ARTICLES.map(articlePage)
