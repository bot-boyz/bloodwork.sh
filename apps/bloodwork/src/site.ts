// The site (apps/bloodwork-site, a TanStack Start app built into this Worker): its prerendered pages and files come
// from the Worker's assets, and anything else from Start's handler, rendered on request (the 404, and under
// `alchemy dev`, where nothing is prerendered, every page). Markdown twins: `/<path>.md`, or a page
// asked for with `Accept: text/markdown` ranked at least as high as HTML, gets the page's markdown (bloodwork-site's
// `negotiate` decides); a path with nothing to serve is bloodwork-site's `notFound` (markdown, or Start's 404 page).

import { negotiate, notFound } from "bloodwork-site/negotiate"
import { PIRSCH_CODE } from "bloodwork-site/pirsch"
import { securityHeaders } from "bloodwork-site/security/headers"
import { render } from "bloodwork-site/src/requestContext"
import { Effect } from "effect"
import { WorkerEnvironment } from "effect-cf"
import { PromiseFailure } from "./errors.ts"
import { DevMode } from "./mode.ts"

/** The scripts a browser runs (JSON-LD is data, which no CSP governs). */
const EXECUTED = 'script:not([type="application/ld+json"])'

/**
 * An HTML page with the site's security headers: every script in it (Start's hydration data, React's stream) gets
 * this response's nonce, which its CSP allows. So the page is never answered from a validator (it has no ETag): a
 * 304's fresh CSP would land on a cached copy whose scripts carry another nonce. Under `alchemy dev` there's no CSP,
 * since Vite's dev client injects inline scripts of its own. Anything but HTML passes through.
 */
const secured = (page: Response, dev: boolean): Response => {
  if (!page.headers.get("Content-Type")?.startsWith("text/html")) return page
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))

  const stamped = dev
    ? page
    : new HTMLRewriter().on(EXECUTED, { element: (script) => void script.setAttribute("nonce", nonce) }).transform(page)

  const response = new Response(stamped.body, page)
  response.headers.delete("ETag")

  for (const [name, header] of Object.entries(securityHeaders([`'nonce-${nonce}'`], Boolean(PIRSCH_CODE)))) {
    if (name !== "Content-Security-Policy" || !dev) response.headers.set(name, header)
  }

  return response
}

/** `promise`, from code outside ours (the assets, Start, bloodwork-site's 404), as an Effect. */
const outside = (what: string, promise: () => Promise<Response>) =>
  Effect.tryPromise({ try: promise, catch: (cause) => new PromiseFailure({ message: `${what} failed`, cause }) })

/** The prerendered file at `request`'s path, else Start's answer, rendered on request. */
const serve = Effect.fn("site.serve")(function* (request: Request) {
  const { ASSETS } = yield* WorkerEnvironment
  const dev = yield* DevMode
  const asset = yield* outside("The assets' fetch", () => ASSETS.fetch(request))

  return secured(
    asset.status === 404 ? yield* outside("Start's render", () => Promise.resolve(render(request, {}))) : asset,
    dev
  )
})

/**
 * The site's answer to `request`. A page asked for as markdown is the whole file, whatever the request's validators:
 * a page's scripts carry this response's nonce, and a twin's token count (approximately ceil(characters / 4), the usual
 * rule of thumb for English text) is read off its text. Start answers 406 to a page asked for without HTML in its
 * Accept (a markdown fetch of a path it has nothing for), which is the 404 too.
 */
export const sitePage = Effect.fn("site.sitePage")(function* (request: Request) {
  const page = negotiate(request)

  if (!page) {
    const response = yield* serve(request)

    return response.status === 404 || response.status === 406
      ? yield* outside("The 404 page", () => notFound(request, () => Promise.resolve(response)))
      : response
  }

  const headers = new Headers(request.headers)
  headers.delete("If-None-Match")
  headers.delete("If-Modified-Since")
  const served = yield* serve(new Request(new URL(page.path, request.url), { headers }))

  const markdown =
    page.markdown && served.ok
      ? yield* Effect.tryPromise({
          try: () => served.text(),
          catch: (cause) => new PromiseFailure({ message: "The page's markdown couldn't be read", cause })
        })
      : undefined

  const response = new Response(request.method === "HEAD" ? null : (markdown ?? served.body), served)

  for (const [name, value] of Object.entries(page.headers)) response.headers.set(name, value)

  if (markdown !== undefined) response.headers.set("X-Markdown-Tokens", String(Math.ceil(markdown.length / 4)))

  return response
})
