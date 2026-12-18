// The Worker's HTTP routes, as `HttpRouter` layers: `SitePages` (the site, and OpenAI's domain verification), the
// Worker's own `WorkerRoutes` beside it (webhooks, signed PDFs, the quote and orders pages, paying over HTTP, the map
// and video files), and `mcpHostRoutes`, the MCP host's. Handlers read the Worker's web `Request` (effect-cf's
// `NativeRequest`) and answer a web `Response`, passed through whole (`respond`). src/index.ts picks the host's router.
import { Config, Effect } from "effect"
import { Worker } from "effect-cf"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { withLegacyClients } from "mcp-legacy"
import { pageView } from "./analytics.ts"
import { stripeWebhook } from "./checkout.ts"
import { eventsRequest } from "./events.ts"
import { mapFile } from "./maps.ts"
import { McpRoutes } from "./mcp.ts"
import { DevMode } from "./mode.ts"
import { orderOverHttp, requisition } from "./ordering.ts"
import { ordersPage } from "./ordersPage.ts"
import { QUOTE_ID, QUOTE_ID_SOURCE } from "./quotes.ts"
import { resultsPdf } from "./results.ts"
import { resultsShare } from "./resultsShare.ts"
import { serverCard } from "./serverCard.ts"
import { quotePage } from "./session.ts"
import { sitePage } from "./site.ts"
import { traceMcp } from "./trace.ts"
import { videoFile } from "./video.ts"
import { junctionWebhook } from "./webhooks.ts"

/** The Worker's web `Request`, as workerd handed it over. */
export const nativeRequest = Worker.NativeRequest

/** A web `Response` as the router's answer, passed through whole: status, headers and body as they are. */
export const respond = (response: Response) => HttpServerResponse.raw(response, { status: response.status })

/** A route's path parameter (`:name`). */
const param = (name: string) => Effect.map(HttpRouter.params, (params) => params[name] ?? "")

/** The request's `t` (a signed link's token). */
const token = Effect.map(nativeRequest, (request) => new URL(request.url).searchParams.get("t"))

/** The site's answer (src/site.ts): every path no route of ours takes, and a route's path that isn't ours after all. */
const site = Effect.flatMap(nativeRequest, sitePage).pipe(Effect.map(respond))

/**
 * One of the Worker's own pages, its failure logged and answered 500 with a line a person can act on (and a
 * webhook's sender retries).
 */
const page = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.catchCause(effect, (cause) =>
    Effect.flatMap(nativeRequest, (request) =>
      Effect.as(
        Effect.logError(`${request.method} ${new URL(request.url).pathname} failed`, cause),
        new Response("Something went wrong; try again shortly.", { status: 500 })
      )
    )
  )

/** `f` of the request, as a page. */
const pageOf = <E, R>(f: (request: Request) => Effect.Effect<Response, E, R>) =>
  Effect.flatMap(nativeRequest, (request) => page(f(request))).pipe(Effect.map(respond))

const APPS_CHALLENGE = "/.well-known/openai-apps-challenge"

/**
 * OpenAI's domain verification for the ChatGPT plugin directory, on the MCP host and the apex alike: the submission
 * portal's token, as plain text; unset, a 404.
 */
const appsChallenge = Effect.map(Config.String("OPENAI_APPS_CHALLENGE").pipe(Config.withDefault("")), (challenge) =>
  challenge
    ? HttpServerResponse.text(challenge, { contentType: "text/plain; charset=utf-8" })
    : HttpServerResponse.text("Not found", { status: 404 })
)

/** The site, wherever no other route answers. */
export const SitePages = HttpRouter.addAll([
  HttpRouter.route("GET", APPS_CHALLENGE, appsChallenge),
  HttpRouter.route("*", "*", site)
])

const RESULTS_PDF = new RegExp(`^(${QUOTE_ID_SOURCE})\\.pdf$`)

const QUOTE_PAGE = new RegExp(`^/q/${QUOTE_ID_SOURCE}$`)

/** `GET /requisitions/<quote id>?t=`: the requisition PDF behind its signed link. */
const requisitionRoute = Effect.gen(function* () {
  const id = yield* param("id")

  return QUOTE_ID.test(id) ? respond(yield* page(requisition(id, yield* token))) : yield* site
})

/** `GET /results/<quote id>.pdf?t=`: the lab's report behind its signed link. */
const resultsPdfRoute = Effect.gen(function* () {
  const id = RESULTS_PDF.exec(yield* param("file"))?.[1]

  return id ? respond(yield* page(resultsPdf(id, yield* token))) : yield* site
})

/** `/results/<quote id>/share?t=`: the results email's page that lets the agent read them (src/resultsShare.ts). */
const resultsShareRoute = Effect.gen(function* () {
  const id = yield* param("id")
  const request = yield* nativeRequest

  return QUOTE_ID.test(id) ? respond(yield* page(resultsShare(request, id, yield* token))) : yield* site
})

/** `/q/<quote id>[/…]`, the quote's page and its calls (src/session.ts); a GET of the page itself is a page view. */
const quoteRoute = Effect.gen(function* () {
  const request = yield* nativeRequest
  const answer = yield* page(quotePage(request))

  if (answer === undefined) return yield* site

  if (request.method === "GET" && answer.status === 200 && QUOTE_PAGE.test(new URL(request.url).pathname))
    yield* pageView(request, "/q")

  return respond(answer)
})

/** `/orders` and its calls (src/ordersPage.ts); a GET of `/orders` itself is a page view. */
const ordersRoute = Effect.gen(function* () {
  const request = yield* nativeRequest
  const url = new URL(request.url)
  const answer = yield* page(ordersPage(request, url))

  if (request.method === "GET" && answer.status === 200 && url.pathname === "/orders")
    yield* pageView(request, "/orders")

  return respond(answer)
})

/** A file from one of the buckets, by its route's handler. */
const fileRoute = <E, R>(file: (request: Request, url: URL) => Effect.Effect<Response, E, R>) =>
  pageOf((request) => file(request, new URL(request.url)))

/** The Worker's own routes beside the site: they need its services. `POST /v1/orders` answers its own failures. */
export const WorkerRoutes = HttpRouter.addAll([
  HttpRouter.route("POST", "/webhooks/stripe", pageOf(stripeWebhook)),
  HttpRouter.route("POST", "/webhooks/junction", pageOf(junctionWebhook)),
  HttpRouter.route("GET", "/requisitions/:id", requisitionRoute),
  HttpRouter.route("GET", "/results/:file", resultsPdfRoute),
  HttpRouter.route("*", "/results/:id/share", resultsShareRoute),
  HttpRouter.route("*", "/orders/*", ordersRoute),
  HttpRouter.route("*", "/q/*", quoteRoute),
  HttpRouter.route("*", "/maps/*", fileRoute(mapFile)),
  HttpRouter.route("*", "/video/*", fileRoute(videoFile)),
  HttpRouter.route("POST", "/v1/orders", Effect.flatMap(nativeRequest, orderOverHttp).pipe(Effect.map(respond)))
])

/**
 * The MCP host's GET and HEAD: someone (or a fetch tool) opening the MCP URL goes to the homepage; MCP's own GET, an
 * SSE stream, stays with the endpoint (the server answers it 405).
 */
const opened = <E, R>(endpoint: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  Effect.gen(function* () {
    const request = yield* nativeRequest

    if (request.headers.get("accept")?.includes("text/event-stream")) return yield* endpoint

    return HttpServerResponse.redirect(`${yield* Config.String("ORIGIN")}/`, { status: 302 })
  })

/** The methods MCP's endpoint takes, besides GET. */
const ENDPOINT_METHODS = ["POST", "DELETE", "PUT", "PATCH", "OPTIONS"] as const

/**
 * The MCP host (mcp.bloodwork.sh; mcp.localhost:8710 in dev): its Server Card (src/serverCard.ts), OpenAI's domain
 * verification, the homepage for a browser, and every other request to `endpoint`.
 */
export const mcpHostRoutes = <E, R>(endpoint: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  HttpRouter.addAll([
    HttpRouter.route("GET", "/server-card", Effect.flatMap(nativeRequest, serverCard).pipe(Effect.map(respond))),
    HttpRouter.route("GET", APPS_CHALLENGE, appsChallenge),
    HttpRouter.route("GET", "*", opened(endpoint)),
    HttpRouter.route("HEAD", "*", opened(endpoint)),
    ...ENDPOINT_METHODS.map((method) => HttpRouter.route(method, "*", endpoint))
  ])

/**
 * The MCP endpoint (src/mcp.ts) behind `withLegacyClients`, which translates older clients' requests first, so theirs
 * reach events too: the Events extension's `events/*` methods, which McpServer can't serve, go to src/events.ts, and
 * everything else to the server. Under `alchemy dev` each request is traced first (src/trace.ts).
 */
export const McpEndpoint = Effect.gen(function* () {
  const server = yield* HttpRouter.toHttpEffect(McpRoutes)
  const dev = yield* DevMode

  const endpoint = withLegacyClients(
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      const source = request.source

      if (
        request.method === "POST" &&
        request.headers["mcp-method"]?.startsWith("events/") &&
        source instanceof Request
      ) {
        return respond(yield* eventsRequest(source))
      }

      return yield* server
    })
  )

  return dev ? Effect.andThen(Effect.flatMap(nativeRequest, traceMcp), endpoint) : endpoint
})

/** The site's own build serves no MCP endpoint (src/index.ts). */
export const NoEndpoint = Effect.succeed(HttpServerResponse.text("Not found", { status: 404 }))
