// HTML → markdown for the markdown twins: a small parser for React's server output (well-formed, quoted attributes,
// escaped text) and a converter for what the page's <main> uses. Headings, paragraphs, lists, links (made absolute),
// tables, the setup prompt as a fenced block, the FAQ as questions and answers; decorative parts (the rack, the
// figures, anything aria-hidden, buttons, images, SVG) are dropped.

import { SECTIONS } from "../src/content"

export type HtmlNode =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "element"
      readonly tag: string
      readonly attrs: Readonly<Record<string, string>>
      readonly children: Array<HtmlNode>
    }

type Element = Extract<HtmlNode, { kind: "element" }>

const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "))

const RAW = new Set(["script", "style"])

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? match

    const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))

    return String.fromCodePoint(code)
  })

const attributes = (source: string): Record<string, string> => {
  const attrs: Record<string, string> = {}

  for (const match of source.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
    attrs[match[1]!.toLowerCase()] = decode(match[2] ?? match[3] ?? match[4] ?? "")

  return attrs
}

export const parseHtml = (html: string): Array<HtmlNode> => {
  const root: Element = { kind: "element", tag: "#root", attrs: {}, children: [] }
  const stack: Array<Element> = [root]

  const tag =
    /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi

  let at = 0

  const text = (until: number) => {
    if (until > at) stack.at(-1)!.children.push({ kind: "text", text: decode(html.slice(at, until)) })
  }

  for (let match = tag.exec(html); match; match = tag.exec(html)) {
    text(match.index)
    at = tag.lastIndex

    const [, closing, opening, attrs = "", selfClosing] = match

    if (closing) {
      const name = closing.toLowerCase()
      const index = stack.findLastIndex((element) => element.tag === name)

      if (index > 0) stack.length = index
    } else if (opening) {
      const name = opening.toLowerCase()
      const element: Element = { kind: "element", tag: name, attrs: attributes(attrs), children: [] }
      stack.at(-1)!.children.push(element)

      if (RAW.has(name)) {
        const end = html.toLowerCase().indexOf(`</${name}`, at)
        at = end === -1 ? html.length : end
        tag.lastIndex = at
      } else if (!selfClosing && !VOID.has(name)) stack.push(element)
    }
  }

  text(html.length)

  return root.children
}

export const find = (nodes: ReadonlyArray<HtmlNode>, test: (element: Element) => boolean): Element | undefined => {
  for (const node of nodes) {
    if (node.kind !== "element") continue

    if (test(node)) return node

    const inner = find(node.children, test)

    if (inner) return inner
  }

  return undefined
}

// Every element that passes `test`, in document order, without looking inside one that does or one `skip` rejects.
const findAll = (
  nodes: ReadonlyArray<HtmlNode>,
  test: (element: Element) => boolean,
  skip: (element: Element) => boolean = () => false
): Array<Element> =>
  nodes.flatMap((node) => {
    if (node.kind !== "element" || skip(node)) return []

    return test(node) ? [node] : findAll(node.children, test, skip)
  })

export const textOf = (node: HtmlNode): string =>
  node.kind === "text" ? node.text : node.children.map((child) => textOf(child)).join("")

// ── conversion ────────────────────────────────────────────────────────────────

const DROPPED_TAGS = new Set(
  "script style svg canvas button noscript template img picture video audio iframe input select textarea link meta form dialog".split(
    " "
  )
)

const BLOCK_TEXT = new Set("div p li pre h1 h2 h3 h4 h5 h6 tr section figure blockquote".split(" "))

// The setup prompt is kept though it's a button (it copies itself).
const dropped = (element: Element): boolean =>
  (DROPPED_TAGS.has(element.tag) && !("data-prompt" in element.attrs)) ||
  element.attrs["aria-hidden"] === "true" ||
  "hidden" in element.attrs ||
  element.attrs.role === "img" ||
  element.attrs.role === "presentation" ||
  element.attrs["data-md"] === "skip"

// Indentation and fenced blocks are kept out of the whitespace clean-up by placeholders, restored at the end.
const INDENT = "\uE001"

type Context = { readonly origin: string; readonly fences: Array<string>; readonly faq: boolean }

const fence = (context: Context, body: string, lang = "text"): string => {
  const ticks = body.includes("```") ? "````" : "```"
  context.fences.push(`${ticks}${lang}\n${body.replace(/\n+$/, "")}\n${ticks}`)

  return `\n\n\uE000${context.fences.length - 1}\uE000\n\n`
}

// Text with line breaks between block elements: what a <pre> or the setup prompt reads as. A <pre> of one element per
// line (mdxcn's terminal: a <code> per line, laid out by CSS) is one line per element.
const linesOf = (node: HtmlNode): string => {
  if (node.kind === "text") return node.text

  if (dropped(node)) return ""

  if (node.tag === "br") return "\n"

  const elements = node.children.filter((child) => child.kind === "element")

  if (node.tag === "pre" && elements.length > 1 && elements.length === node.children.length)
    return `${elements.map((child) => linesOf(child).replace(/\n$/, "")).join("\n")}\n`

  const inner = node.children.map((child) => linesOf(child)).join("")

  return BLOCK_TEXT.has(node.tag) ? `${inner.replace(/\n$/, "")}\n` : inner
}

const absolute = (href: string, origin: string): string => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href

  if (href.startsWith("//")) return `https:${href}`

  if (href.startsWith("#")) return `${origin}/${href}`

  return new URL(href, `${origin}/`).href
}

const inline = (text: string): string => text.replace(/\s+/g, " ").trim()

const cell = (element: Element, context: Context): string =>
  inline(children(element, context).replace(/\n+/g, " ")).replace(/\|/g, "\\|")

// Rows with no text (spacers, rules drawn as rows) are left out.
const table = (element: Element, context: Context): string => {
  const rows = findAll(element.children, (node) => node.tag === "tr", dropped)

  const cells = rows
    .map((row) =>
      row.children.flatMap((child) =>
        child.kind === "element" && (child.tag === "th" || child.tag === "td") && !dropped(child)
          ? [cell(child, context)]
          : []
      )
    )
    .filter((row) => row.some((text) => text !== ""))

  const width = Math.max(0, ...cells.map((row) => row.length))

  if (width === 0) return ""

  const line = (row: ReadonlyArray<string>) =>
    `| ${Array.from({ length: width }, (_, index) => row[index] ?? "").join(" | ")} |`

  const [head = [], ...body] = cells
  const caption = find(element.children, (child) => child.tag === "caption")

  return `\n\n${caption ? `${inline(textOf(caption))}\n\n` : ""}${[line(head), line(Array(width).fill("---")), ...body.map(line)].join("\n")}\n\n`
}

const list = (element: Element, context: Context): string => {
  const items = element.children.filter(
    (child): child is Element => child.kind === "element" && child.tag === "li" && !dropped(child)
  )

  if (context.faq) return items.map((item) => question(item, context)).join("")

  return `\n\n${items
    .map((item, index) => {
      const marker = element.tag === "ol" ? `${index + 1}. ` : "- "

      const body = children(item, context)
        .trim()
        .replace(/\n\s*\n(?=\s*(?:-|\d+\.) )/g, "\n")
        .replace(/\n{3,}/g, "\n\n")

      return `${marker}${body.replace(/\n(?=.)/g, `\n${INDENT.repeat(marker.length)}`)}`
    })
    .join("\n")}\n\n`
}

// An FAQ entry: the first block is the question, the rest the answer. Wrappers (mdxcn's FAQ puts each entry in a grid
// <div>) are descended until the question and answer are siblings.
const question = (element: Element, context: Context): string => {
  const visible = (node: Element) =>
    node.children.filter((child) => (child.kind === "element" ? !dropped(child) : child.text.trim() !== ""))

  let parts = visible(element)

  while (parts.length === 1 && parts[0]?.kind === "element" && visible(parts[0]).length > 1) parts = visible(parts[0])

  const [first, ...rest] = parts

  if (!first) return ""

  const answer = { ...context, faq: false }
  const asked = inline(first.kind === "text" ? first.text : children(first, answer))

  return `\n\n### ${asked}\n\n${rest.map((node) => convert(node, answer)).join("")}\n\n`
}

// Inline formatting that sits inside a word or sentence, so it never needs a space added beside it.
const FORMATTING = new Set("a strong b em i code kbd samp sub sup abbr".split(" "))

const laidOut = (node: HtmlNode | undefined): boolean => node?.kind === "element" && !FORMATTING.has(node.tag)

// Siblings are often set apart by CSS alone (a stat's value and its label in a flex row), so where a layout element
// meets other text letter to letter, a space goes between them.
const children = (element: Element, context: Context): string => {
  let out = ""
  let previous: HtmlNode | undefined

  for (const child of element.children) {
    const text = convert(child, context)

    if (!text) continue

    if ((laidOut(previous) || laidOut(child)) && /[\p{L}\p{N}]$/u.test(out) && /^[\p{L}\p{N}]/u.test(text)) out += " "

    out += text
    previous = child
  }

  return out
}

// An mdxcn frame title's `[ ]` are drawn by CSS, so they're put back here (toMarkdown bolds them). Headings go one
// level down: the twin's own H1 is the page title.
const convert = (node: HtmlNode, context: Context): string => {
  if (node.kind === "text") return node.text.replace(/\s+/g, " ")

  if (dropped(node)) return ""

  if ("data-prompt" in node.attrs) return fence(context, linesOf(node).trim())

  if (node.attrs.role === "listbox") {
    const options = findAll(node.children, (child) => child.attrs.role === "option")
    const chosen = options.find((option) => option.attrs["aria-selected"] === "true") ?? options[0]

    return chosen ? inline(chosen.attrs["aria-label"] ?? textOf(chosen)) : ""
  }

  if (node.attrs.class?.split(/\s+/).includes("graph-title-ink")) return `[ ${children(node, context).trim()} ]`

  const id = node.attrs.id

  if (id === SECTIONS.faq) return children(node, { ...context, faq: true })

  switch (node.tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const level = Math.min(Number(node.tag[1]) + 1, 6)

      return `\n\n${"#".repeat(level)} ${inline(children(node, context))}\n\n`
    }

    case "p":
    case "div":
    case "section":
    case "article":
    case "figure":
    case "figcaption":
    case "header":
    case "footer":
    case "aside":
    case "nav":
    case "main":
      return `\n\n${children(node, context)}\n\n`
    case "details":
      return context.faq ? question(node, context) : `\n\n${children(node, context)}\n\n`
    case "summary":
      return `\n\n**${inline(children(node, context))}**\n\n`
    case "blockquote":
      return `\n\n${children(node, context)
        .trim()
        .split("\n")
        .map((line) => `> ${line.trim()}`)
        .join("\n")}\n\n`
    case "ul":
    case "ol":
      return list(node, context)
    case "dl": {
      const out: Array<string> = []

      for (const child of node.children) {
        if (child.kind !== "element" || dropped(child)) continue
        const body = inline(children(child, context))

        if (child.tag === "dt") out.push(context.faq ? `\n\n### ${body}\n\n` : `\n\n**${body}**\n\n`)

        if (child.tag === "dd") out.push(`\n\n${children(child, context)}\n\n`)
      }

      return out.join("")
    }

    case "table":
      return table(node, context)
    case "pre":
      return fence(context, linesOf(node), node.attrs["data-lang"])
    case "br":
      return "\n"
    case "hr":
      return "\n\n---\n\n"
    case "code":
    case "kbd":
    case "samp": {
      const code = inline(textOf(node))

      return code ? `\`${code}\`` : ""
    }

    case "strong":
    case "b": {
      const body = inline(children(node, context))

      return body ? `**${body}**` : ""
    }

    case "em":
    case "i": {
      const body = inline(children(node, context))

      return body ? `_${body}_` : ""
    }

    case "a": {
      const body = inline(children(node, context))
      const href = node.attrs.href

      if (!body) return ""

      if (!href) return body

      return `[${body}](${absolute(href, context.origin)})`
    }

    default:
      return children(node, context)
  }
}

// Markdown for `nodes`, with links made absolute against `origin`. mdxcn frame titles (`[ TITLE ]` from convert, on a
// line of their own, maybe indented in a list item) become bold, and a fence in a list item takes the item's indent on
// every line, so it stays in the item.
export const toMarkdown = (nodes: ReadonlyArray<HtmlNode>, origin: string): string => {
  const context: Context = { origin, fences: [], faq: false }
  const raw = nodes.map((node) => convert(node, context)).join("")

  return raw
    .split("\n")
    .map((line) => line.trim().replaceAll(INDENT, " "))
    .map((line) => line.replace(/^( *(?:(?:-|\d+\.) )?)\[ (.+) \]$/, "$1**$2**"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^( *)\uE000(\d+)\uE000/gm, (_, indent: string, index: string) =>
      context.fences[Number(index)]!.replace(/^(?=.)/gm, indent)
    )
    .trim()
}
