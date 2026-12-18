// The comparisons' and articles' text (compare.ts, articles/*.md): a small markdown — `## ` and `### ` headings,
// paragraphs, `- ` and `1. ` lists, `> ` quotes, `[text](href)` links, `code` spans and ``` fenced blocks (```http,
// ```json…; taken as written: no tokens, links or inline code inside) — plus tokens that fill in catalog.json's
// prices, so no page states a price of ours that quote wouldn't charge:
//
//   {card:<slug>:<lab>}    the entry's lowest card price at that lab ("$231.02")
//   {wallet:<slug>:<lab>}  the same from an agent's wallet
//   {codes:<slug>:<lab>}   the lab's codes for it ("5224, 91726")
//   {turnaround:<slug>:<lab>}  its first version's typical turnaround ("4 days (6 at most)")
//   {checked}              the day catalog.json's prices were read
//   {prices:<slug>,…}      (a block of its own) a table of each entry's lowest card price at Quest and Labcorp
//
// A link to `source:<id>` is a cited source (sources.ts), rendered as its URL and listed under the page. A dollar
// amount anywhere but inside a cited link's text throws at build: a competitor's price is always cited, and ours always
// comes from a token.

import { MCP_URL, ORIGIN } from "../content"
import { CATALOG, LAB_NAMES, money, spread, TEST_PAGES_DATA, type TestPage, turnaroundText } from "../labTests/catalog"
import type { Lab } from "../labTests/snapshot"
import { type SourceId, SOURCES } from "./sources"

// `key`: its place in its sentence or document, for React (they're fixed, never reordered).
export type Inline =
  | { readonly key: string; readonly kind: "text"; readonly text: string }
  | { readonly key: string; readonly kind: "code"; readonly text: string }
  | {
      readonly key: string
      readonly kind: "link"
      readonly text: string
      readonly href: string
      readonly source?: SourceId
    }

export type Item = { readonly key: string; readonly inline: ReadonlyArray<Inline> }

export type Block = { readonly key: string } & (
  | { readonly kind: "h2" | "h3"; readonly id: string; readonly text: string }
  | { readonly kind: "p" | "quote"; readonly inline: ReadonlyArray<Inline> }
  | { readonly kind: "ul" | "ol"; readonly items: ReadonlyArray<Item> }
  | { readonly kind: "prices"; readonly pages: ReadonlyArray<TestPage> }
  | { readonly kind: "setup" }
  | { readonly kind: "code"; readonly lang: string; readonly text: string }
)

const pageOf = (slug: string) => {
  const page = TEST_PAGES_DATA.find((candidate) => candidate.entry.slug === slug)

  if (!page) throw new Error(`no test or panel page for "${slug}"`)

  return page
}

/** An entry's lowest price at a lab, in cents; throws where that lab prices none. */
export const lowest = (slug: string, lab: Lab, key: "card_cents" | "wallet_cents") => {
  const lows = pageOf(slug).test[lab].flatMap((version) => spread(version, key)?.low ?? [])

  if (lows.length === 0) throw new Error(`${slug} has no ${key} price at ${LAB_NAMES[lab]}`)

  return Math.min(...lows)
}

const TOKEN = /\{([a-z]+)(?::([a-z0-9-]+))?(?::([a-z]+))?\}/g

const isLab = (lab: string | undefined): lab is Lab => lab === "quest" || lab === "labcorp"

// An inline token's text.
const token = (whole: string, name: string, slug?: string, lab?: string) => {
  if (name === "checked" && slug === undefined) return CATALOG.checked

  if ((name === "card" || name === "wallet") && slug && isLab(lab))
    return money(lowest(slug, lab, name === "card" ? "card_cents" : "wallet_cents"))

  if (name === "codes" && slug && isLab(lab))
    return pageOf(slug)
      .test[lab].map((version) => version.code)
      .join(", ")

  if (name === "turnaround" && slug && isLab(lab)) {
    const version = pageOf(slug).test[lab][0]
    const text = version && turnaroundText(version)

    if (!text) throw new Error(`${slug} has no turnaround at ${LAB_NAMES[lab]}`)

    return text
  }

  throw new Error(`unknown token ${whole}`)
}

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g

const sourceOf = (href: string): SourceId | undefined => {
  if (!href.startsWith("source:")) return undefined
  const id = href.slice("source:".length)

  if (!(id in SOURCES)) throw new Error(`unknown source "${id}"`)

  // SAFETY: checked against SOURCES' keys just above.
  return id as SourceId
}

// Refuses a dollar amount outside a cited link's text: ours come from tokens, which are filled in after this check.
const assertCited = (text: string) => {
  const uncited = text.replace(LINK, (_, label: string, href: string) => (href.startsWith("source:") ? "" : label))
  const amount = /\$\s?\d/.exec(uncited)

  if (amount)
    throw new Error(`a price that's neither a token nor cited: "…${uncited.slice(amount.index, amount.index + 40)}…"`)
}

// An inline part before its key.
type Unkeyed = Inline extends infer Part ? (Part extends Inline ? Omit<Part, "key"> : never) : never

// Text and links, tokens filled in.
const linked = (raw: string): ReadonlyArray<Unkeyed> => {
  const text = raw.replace(TOKEN, token)
  const parts: Array<Unkeyed> = []
  let last = 0

  for (const match of text.matchAll(LINK)) {
    if (match.index > last) parts.push({ kind: "text", text: text.slice(last, match.index) })
    const href = match[2]!
    const source = sourceOf(href)
    parts.push(
      source
        ? { kind: "link", text: match[1]!, href: SOURCES[source].url, source }
        : { kind: "link", text: match[1]!, href }
    )
    last = match.index + match[0].length
  }

  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) })

  return parts
}

/** Inline text: `code` spans kept as written, tokens filled in, links (a `source:` one resolved to its URL) split out. */
export const inline = (raw: string): ReadonlyArray<Inline> => {
  assertCited(raw)

  const parts = raw
    .split(/(`[^`]+`)/)
    .flatMap((piece): ReadonlyArray<Unkeyed> =>
      /^`[^`]+`$/.test(piece) ? [{ kind: "code", text: piece.slice(1, -1) }] : piece ? linked(piece) : []
    )

  return parts.map((part, at): Inline => ({ ...part, key: String(at) }))
}

/** Inline text as a reader sees it: the JSON-LD's and the meta description's words. */
export const plain = (raw: string) =>
  inline(raw)
    .map((part) => part.text)
    .join("")

const idOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

// A fenced block, kept whole (it may hold blank lines), and the text between fences.
const FENCE = /^```([a-z]*)\n([\s\S]*?)\n```$/gm

/**
 * The blocks of a markdown body. split() puts each fence's language and body after the text before it: [text, lang,
 * body, text, …].
 */
export const blocks = (markdown: string): ReadonlyArray<Block> =>
  markdown
    .trim()
    .split(FENCE)
    .flatMap((piece, at, all): ReadonlyArray<string | { readonly lang: string; readonly text: string }> => {
      if (at % 3 === 0) return piece.split(/\n\s*\n/).flatMap((chunk) => (chunk.trim() ? [chunk] : []))

      if (at % 3 === 1) return [{ lang: piece || "text", text: all[at + 1]! }]

      return []
    })
    .map((chunk, index): Block => {
      const key = String(index)

      if (typeof chunk !== "string") {
        assertCited(chunk.text)

        return { key, kind: "code", ...chunk }
      }

      const block = chunk.trim()
      const lines = block.split("\n").map((line) => line.trim())
      const heading = /^(#{2,3}) (.+?)(?: \{#([a-z0-9-]+)\})?$/.exec(block)

      if (heading)
        return { key, kind: heading[1] === "##" ? "h2" : "h3", id: heading[3] ?? idOf(heading[2]!), text: heading[2]! }

      const prices = /^\{prices:([a-z0-9,-]+)\}$/.exec(block)

      if (prices) return { key, kind: "prices", pages: prices[1]!.split(",").map(pageOf) }

      if (block === "{setup}") return { key, kind: "setup" }

      if (lines.every((line) => line.startsWith("- ")))
        return { key, kind: "ul", items: lines.map((line, at) => ({ key: String(at), inline: inline(line.slice(2)) })) }

      if (lines.every((line) => /^\d+\. /.test(line)))
        return {
          key,
          kind: "ol",
          items: lines.map((line, at) => ({ key: String(at), inline: inline(line.replace(/^\d+\. /, "")) }))
        }

      if (lines.every((line) => line.startsWith(">")))
        return { key, kind: "quote", inline: inline(lines.map((line) => line.replace(/^>\s?/, "")).join(" ")) }

      if (block.startsWith("#")) throw new Error(`unsupported heading: ${block.slice(0, 60)}`)

      return { key, kind: "p", inline: inline(lines.join(" ")) }
    })

/** Every source a page's blocks cite, in order of first citation. */
export const citedIn = (all: ReadonlyArray<Block>): ReadonlyArray<SourceId> => {
  const ids = all.flatMap((block) => {
    const parts =
      block.kind === "p" || block.kind === "quote"
        ? block.inline
        : block.kind === "ul" || block.kind === "ol"
          ? block.items.flatMap((item) => item.inline)
          : []

    return parts.flatMap((part) => (part.kind === "link" && part.source ? [part.source] : []))
  })

  return [...new Set(ids)]
}

/**
 * A markdown page in this format (guides/articles.ts, tools/tools.ts): its header's `fields`, its
 * title, its answer paragraph and the rest. `name` is its file, for the errors. It's written with production's URLs,
 * which become this deployment's (the dev tunnel's, say), code and fences included.
 */
export const parseDoc = <Field extends string>(raw: string | undefined, name: string, wanted: ReadonlyArray<Field>) => {
  const file = raw?.replaceAll("https://mcp.bloodwork.sh", MCP_URL).replaceAll("https://bloodwork.sh", ORIGIN)

  if (file === undefined) throw new Error(`${name} is missing`)
  const match = /^---\n([\s\S]*?)\n---\n+# (.+)\n+([\s\S]*)$/.exec(file)

  if (!match) throw new Error(`${name}: no header or title`)

  const header = Object.fromEntries(
    match[1]!.split("\n").map((line) => {
      const [key, ...value] = line.split(":")

      return [key!.trim(), value.join(":").trim()]
    })
  )

  // SAFETY: one entry per wanted field, each a non-empty string (a missing one throws above).
  const fields = Object.fromEntries(
    wanted.map((field) => {
      const value = header[field]

      if (!value) throw new Error(`${name}: no ${field}`)

      return [field, value]
    })
  ) as Record<Field, string>

  const [first, ...rest] = blocks(match[3]!)

  if (first?.kind !== "p") throw new Error(`${name}: the first block isn't the answer paragraph`)

  return { ...fields, heading: match[2]!.trim(), answer: first.inline, body: rest }
}
