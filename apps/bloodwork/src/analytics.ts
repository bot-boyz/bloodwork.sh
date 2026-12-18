// bloodwork.sh's analytics (`Analytics`), sent to Pirsch's server-side API over HttpClient after the response
// (src/background.ts), never blocking or failing a request. The homepage counts its own page views and events with
// pa.js (bloodwork-site's analytics.ts); the Worker sends the rest:
// - page views of the quote's page (`/q`, never its id) and the orders page (`/orders`, never its link's email hash or
//   token, nor its referrer), with the visitor's own IP, User-Agent and client hints, which Pirsch hashes with a daily
//   salt and doesn't keep (as its script would);
// - events, each under a synthetic visitor: an IPv6 in the 2001:db8::/32 documentation range derived from
//   HMAC(PIRSCH_IDENTITY_SECRET, key) plus a fixed desktop User-Agent (Pirsch drops hits whose UA looks like a bot,
//   which an MCP client's does). Quote events are keyed by the quote's id, so one quote is one visitor and its funnel
//   reads `quote_created` → `consent_given` → `paid` → `results_ready`; `tool_called` is keyed by the MCP client's
//   name (`client`), since an agent is known only by the quotes it holds.
// Events carry no personal or health data: no names, emails, tests, prices or results.
//
// Without PIRSCH_ACCESS_KEY nothing is sent. Failures are logged, never raised. Under `alchemy dev` PIRSCH_API_URL
// points at the Worker's stand-in (src/pirschStandIn.ts).
import { Config, Context, Effect, Layer, Option, Redacted } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import { background } from "./background.ts"

/** The Pirsch site everything reports to. */
const HOSTNAME = "bloodwork.sh"

/** Every synthetic visitor's User-Agent: a plain desktop Chrome, which Pirsch doesn't take for a bot. */
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"

type Meta = Readonly<Record<string, string | number | boolean>>

type Body = Readonly<Record<string, string | number | Meta>>

/** The request headers Pirsch reads a page view's visitor from, as its script would send them. */
const FORWARDED = [
  ["accept_language", "accept-language"],
  ["referrer", "referer"],
  ["sec_ch_ua", "sec-ch-ua"],
  ["sec_ch_ua_mobile", "sec-ch-ua-mobile"],
  ["sec_ch_ua_platform", "sec-ch-ua-platform"],
  ["sec_ch_ua_platform_version", "sec-ch-ua-platform-version"],
  ["sec_ch_width", "sec-ch-width"],
  ["sec_ch_viewport_width", "sec-ch-viewport-width"]
] as const

/** Pirsch's write-only key and API, and the secret the synthetic visitors derive from. */
interface Pirsch {
  readonly key: Redacted.Redacted
  readonly apiUrl: string
  readonly identity: Redacted.Redacted
  readonly http: HttpClient.HttpClient
}

/** One hit or event to Pirsch; an answer of 300 or more is logged with the start of its body. */
const post = (pirsch: Pirsch, endpoint: "hit" | "event", body: Body) =>
  Effect.gen(function* () {
    const response = yield* pirsch.http.execute(
      HttpClientRequest.post(`${pirsch.apiUrl}/${endpoint}`).pipe(
        HttpClientRequest.bearerToken(pirsch.key),
        HttpClientRequest.bodyText(JSON.stringify({ hostname: HOSTNAME, ...body }), "application/json")
      )
    )

    if (response.status >= 300) {
      yield* Effect.logWarning(
        `pirsch: ${endpoint} failed: HTTP ${response.status} ${(yield* response.text).slice(0, 200)}`
      )
    }
  }).pipe(Effect.catch((error) => Effect.logWarning(`pirsch: ${endpoint} failed`, error)))

/** The synthetic visitor for `key`: the same IPv6 every time. WebCrypto's HMAC can't fail on a key it imported. */
const visitorIp = (pirsch: Pirsch, key: string) =>
  Effect.gen(function* () {
    const encoder = new TextEncoder()

    const hmac = yield* Effect.promise(() =>
      crypto.subtle.importKey(
        "raw",
        encoder.encode(Redacted.value(pirsch.identity)),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      )
    )

    const mac = new Uint8Array(yield* Effect.promise(() => crypto.subtle.sign("HMAC", hmac, encoder.encode(key))))

    return [
      "2001",
      "db8",
      ...Array.from({ length: 6 }, (_, i) => ((mac[2 * i]! << 8) | mac[2 * i + 1]!).toString(16))
    ].join(":")
  })

/** An event under `key`'s synthetic visitor, sent after the response. */
const event = (pirsch: Pirsch, key: string, name: string, meta: Meta) =>
  background(
    "pirsch: event",
    Effect.flatMap(visitorIp(pirsch, key), (ip) =>
      post(pirsch, "event", {
        url: `https://${HOSTNAME}/`,
        ip,
        user_agent: USER_AGENT,
        event_name: name,
        event_duration: 0,
        event_meta: meta
      })
    )
  )

/** The orders page's own links carry its token, so whatever referred it isn't sent. */
const forwarded = (request: Request, path: "/q" | "/orders") =>
  FORWARDED.flatMap(([field, header]) => {
    const value = request.headers.get(header)

    return value && !(path === "/orders" && field === "referrer") ? [[field, value]] : []
  })

const make = Effect.gen(function* () {
  const key = yield* Config.option(Config.Redacted("PIRSCH_ACCESS_KEY"))
  const apiUrl = yield* Config.String("PIRSCH_API_URL").pipe(Config.withDefault("https://api.pirsch.io/api/v1"))
  const identity = yield* Config.option(Config.Redacted("PIRSCH_IDENTITY_SECRET"))
  const http = yield* HttpClient.HttpClient

  const pirsch = Option.zipWith(key, identity, (k, i): Pirsch => ({ key: k, apiUrl, identity: i, http }))

  return {
    pageView: (request: Request, path: "/q" | "/orders") => {
      const ip = request.headers.get("cf-connecting-ip")

      if (Option.isNone(pirsch) || !ip) return Effect.void

      return background(
        "pirsch: hit",
        post(pirsch.value, "hit", {
          url: `https://${HOSTNAME}${path}`,
          ip,
          user_agent: request.headers.get("user-agent") ?? "",
          ...Object.fromEntries(forwarded(request, path))
        })
      )
    },
    quoteEvent: (quoteId: string, name: string, meta: Meta = {}) =>
      Option.isSome(pirsch) ? event(pirsch.value, quoteId, name, meta) : Effect.void,
    toolCalled: (tool: string, client: string, failed: boolean) =>
      Option.isSome(pirsch)
        ? event(pirsch.value, `client:${client}`, "tool_called", { tool, client, ...(failed ? { failed: true } : {}) })
        : Effect.void
  }
})

/** Pirsch, where the Worker has its key (bindings.ts `PIRSCH_ACCESS_KEY`); without it, every call does nothing. */
export class Analytics extends Context.Service<Analytics, Effect.Success<typeof make>>()("bloodwork/Analytics") {
  static readonly make = make

  /** Needs an `HttpClient`. */
  static readonly layer = Layer.effect(this, this.make)
}

/** A page view of `path` by the browser that sent `request`. One without a client IP isn't sent. */
export const pageView = (request: Request, path: "/q" | "/orders") =>
  Effect.flatMap(Analytics, (analytics) => analytics.pageView(request, path))

/** An event about a quote: `quote_created`, `consent_given`, `paid` ({rail}), `results_ready`. */
export const quoteEvent = (quoteId: string, name: string, meta: Meta = {}) =>
  Effect.flatMap(Analytics, (analytics) => analytics.quoteEvent(quoteId, name, meta))

/** A tool call that answered (`failed`: true for a refusal), by the MCP client named in the call's clientInfo. */
export const toolCalled = (tool: string, client: string, failed: boolean) =>
  Effect.flatMap(Analytics, (analytics) => analytics.toolCalled(tool, client, failed))
