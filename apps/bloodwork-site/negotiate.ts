// Markdown content negotiation for the site's Worker (apps/bloodwork/src/site.ts). Web-standard only, so the Worker
// imports it as is. For a GET or HEAD of a public page (pages.ts) it says which path to serve (the page or its twin)
// and the headers to add; anything else (assets, /q/<id>, unknown paths, other methods) is null, and the Worker falls
// through to its own handling.
//
// - `/<path>.md` is the page's markdown twin, always.
// - The page's own path is markdown when Accept names `text/markdown` with a q above 0 and at least the q `text/html`
//   gets (each type's q comes from its most specific matching range: `text/html`, then `text/*`, then `*/*`). A tie
//   is markdown (Claude Code's fetch sends `text/markdown, text/html, */*`); `*/*`, a missing Accept and a browser's
//   Accept get HTML. The HTML names its twin in a `Link` header.
// - Anything else the Worker can't find answers `notFound`: a 404 that points to `/` and `/llms.txt`, as markdown
//   for a `.md` path or a markdown Accept, else the site's 404 page (the root route's notFoundComponent,
//   notFound/), which the caller renders.

import { ORIGIN, PUBLIC_PAGES } from "./pages"

export type Negotiated = {
  // The path to serve: the page's for HTML, the twin's for markdown.
  readonly path: string
  /** Whether that's the twin (the Worker adds its X-Markdown-Tokens). */
  readonly markdown: boolean
  readonly headers: Readonly<Record<string, string>>
}

type Range = { readonly type: string; readonly subtype: string; readonly q: number }

const ranges = (accept: string): ReadonlyArray<Range> =>
  accept.split(",").flatMap((part) => {
    const [mediaType = "", ...params] = part.split(";").map((piece) => piece.trim().toLowerCase())
    const [type, subtype] = mediaType.split("/")

    if (!type || !subtype) return []

    const qParam = params.find((param) => param.startsWith("q="))
    const q = qParam === undefined ? 1 : Number(qParam.slice(2))

    return Number.isFinite(q) ? [{ type, subtype, q: Math.min(Math.max(q, 0), 1) }] : []
  })

// The q the Accept header gives `type/subtype`, from its most specific matching range (RFC 9110 §12.5.1); 0 if none.
const quality = (accepted: ReadonlyArray<Range>, type: string, subtype: string): number => {
  const exact = accepted.find((range) => range.type === type && range.subtype === subtype)
  const anySubtype = accepted.find((range) => range.type === type && range.subtype === "*")
  const any = accepted.find((range) => range.type === "*" && range.subtype === "*")

  return (exact ?? anySubtype ?? any)?.q ?? 0
}

export const prefersMarkdown = (accept: string | null): boolean => {
  if (!accept) return false

  const accepted = ranges(accept)
  const named = accepted.some((range) => range.type === "text" && range.subtype === "markdown" && range.q > 0)

  return named && quality(accepted, "text", "markdown") >= quality(accepted, "text", "html")
}

const markdownHeaders = (canonical: string): Record<string, string> => ({
  "Content-Type": "text/markdown; charset=utf-8",
  "X-Robots-Tag": "noindex, follow",
  Link: `<${ORIGIN}${canonical}>; rel="canonical"`
})

export const negotiate = (request: Request): Negotiated | null => {
  if (request.method !== "GET" && request.method !== "HEAD") return null

  const { pathname } = new URL(request.url)

  const twin = PUBLIC_PAGES.find((page) => page.markdown === pathname)

  if (twin) return { path: twin.markdown, markdown: true, headers: markdownHeaders(twin.path) }

  const page = PUBLIC_PAGES.find((candidate) => candidate.path === pathname)

  if (!page) return null

  if (prefersMarkdown(request.headers.get("Accept")))
    return { path: page.markdown, markdown: true, headers: { ...markdownHeaders(page.path), Vary: "Accept" } }

  return {
    path: page.path,
    markdown: false,
    headers: { Vary: "Accept", Link: `<${page.markdown}>; rel="alternate"; type="text/markdown"` }
  }
}

const NOT_FOUND_MARKDOWN = `# Not found

There's no page here. For an index of the site for language models, read ${ORIGIN}/llms.txt. The site's pages:

${PUBLIC_PAGES.map((page) => `- ${ORIGIN}${page.path} (markdown: ${ORIGIN}${page.markdown})`).join("\n")}
`

export const notFound = async (request: Request, page: () => Promise<Response>): Promise<Response> => {
  const markdown = new URL(request.url).pathname.endsWith(".md") || prefersMarkdown(request.headers.get("Accept"))
  const html = markdown ? null : await page()
  const headers = new Headers(html?.headers)

  headers.set("Content-Type", markdown ? "text/markdown; charset=utf-8" : "text/html; charset=utf-8")
  headers.set("X-Robots-Tag", "noindex")
  headers.set("Vary", "Accept")

  const body = html ? html.body : NOT_FOUND_MARKDOWN

  return new Response(request.method === "HEAD" ? null : body, { status: 404, headers })
}
