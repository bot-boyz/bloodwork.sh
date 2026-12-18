// What the site's pages put in their <head> (each route's `head()`, over the root route's: routes/__root.tsx): the
// homepage's and the catalog pages' meta, links and JSON-LD, and the first screen's font preloads.

import type { LinkHTMLAttributes } from "react"
import { ORIGIN } from "../pages"
import monoRegular from "./fonts/IBMPlexMono-Regular-Basic.woff2?url"
import sansMedium from "./fonts/IBMPlexSans-Medium-Basic.woff2?url"
import sansRegular from "./fonts/IBMPlexSans-Regular-Basic.woff2?url"

type Meta = Record<string, string>

// The first screen's main faces, preloaded: the headline (Sans Medium, the largest paint, so first in line), then its
// body (Sans Regular) and the chips and prompt (Mono Regular) at low priority so they don't compete with it. Over
// HTTP/2 preloading its other two (Mono Medium, Mono's Pi) gains nothing.
const preloads = (
  [
    [sansMedium, "high"],
    [sansRegular, "low"],
    [monoRegular, "low"]
  ] as const
).map(([href, priority]): LinkHTMLAttributes<HTMLLinkElement> => ({
  rel: "preload",
  href,
  as: "font",
  type: "font/woff2",
  crossOrigin: "anonymous",
  fetchPriority: priority
}))

/** A `<script type="application/ld+json">` for the JSON-LD `json`, with `<` escaped so it can't close the script. */
const jsonLdScript = (json: string) => ({ type: "application/ld+json", children: json.replace(/</g, "\\u003c") })

/** A page of the site (the homepage, a catalog page): its title, description, canonical URL, twin and social card. */
export const pageHead = (page: {
  readonly title: string
  readonly description: string
  readonly path: string
  readonly markdown: string
  readonly noindex?: boolean
  readonly meta?: ReadonlyArray<Meta>
  readonly og: ReadonlyArray<Meta>
  /** The page's schema.org data, as JSON. */
  readonly jsonLd?: string
}) => ({
  meta: [
    { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
    { title: page.title },
    ...(page.noindex ? [{ name: "robots", content: "noindex" }] : []),
    { name: "description", content: page.description },
    ...(page.meta ?? []),
    { name: "color-scheme", content: "dark" },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "bloodwork.sh" },
    { property: "og:url", content: `${ORIGIN}${page.path}` },
    ...page.og
  ],
  links: [
    { rel: "canonical", href: `${ORIGIN}${page.path}` },
    { rel: "alternate", type: "text/markdown", href: page.markdown },
    { rel: "alternate", type: "text/plain", href: "/llms.txt", title: "llms.txt" },
    ...preloads
  ],
  ...(page.jsonLd === undefined ? {} : { scripts: [jsonLdScript(page.jsonLd)] })
})
