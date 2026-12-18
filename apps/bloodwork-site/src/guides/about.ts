// The about page (/about): ../about.md in the articles' format, its H2s each a question. Built once into everything
// the page, its JSON-LD (the AboutPage, the organization, the breadcrumbs, and an FAQPage of each question and the text
// under it) and its meta description say.

import { ORIGIN } from "../../pages"
import { breadcrumbList, type Crumb, faqPage, type Question } from "../labTests/catalog"
import { type Block, citedIn, parseDoc, plain } from "./prose"
import { SOURCES } from "./sources"

const FILE = import.meta.glob<string>("../about.md", { query: "?raw", import: "default", eager: true })["../about.md"]

const doc = parseDoc(FILE, "about.md", ["description", "query", "ask", "updated"] as const)

const textOf = (block: Block) => {
  const parts =
    block.kind === "p" || block.kind === "quote"
      ? [block.inline]
      : block.kind === "ul" || block.kind === "ol"
        ? block.items.map((item) => item.inline)
        : []

  return parts.map((inline) => inline.map((part) => part.text).join("")).join(" ")
}

// Each H2 and the text under it, up to the next H2.
const questions: ReadonlyArray<Question> = doc.body.flatMap((block, at): ReadonlyArray<Question> => {
  if (block.kind !== "h2") return []

  if (!block.text.endsWith("?")) throw new Error(`about.md: "${block.text}" isn't a question`)

  const next = doc.body.findIndex((later, index) => index > at && later.kind === "h2")
  const under = doc.body.slice(at + 1, next === -1 ? undefined : next)

  return [{ id: block.id, question: block.text, answer: under.map(textOf).filter(Boolean).join(" ") }]
})

const path = "/about"

const url = `${ORIGIN}${path}`

const description = plain(doc.description)

const crumbs: ReadonlyArray<Crumb> = [{ name: "Home", path: "/" }, { name: "About" }]

const organization = {
  "@type": "Organization",
  "@id": `${ORIGIN}/#organization`,
  name: "bloodwork.sh",
  url: ORIGIN,
  logo: `${ORIGIN}/og.png`
}

export const ABOUT_PAGE_DATA = {
  path,
  url,
  markdown: `${path}.md`,
  title: `${doc.heading} | bloodwork.sh`,
  heading: doc.heading,
  description,
  ask: doc.ask,
  updated: doc.updated,
  answer: doc.answer,
  body: doc.body,
  sources: citedIn([{ key: "answer", kind: "p", inline: doc.answer }, ...doc.body]).map((id) => ({
    id,
    ...SOURCES[id]
  })),
  questions,
  crumbs,
  ld: {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbList(crumbs),
      {
        "@type": "AboutPage",
        name: doc.heading,
        description,
        url,
        dateModified: doc.updated,
        about: { "@id": organization["@id"] }
      },
      organization,
      faqPage(questions)
    ]
  }
}

export type AboutPage = typeof ABOUT_PAGE_DATA
