// The bloodwork Worker: the agent MCP at the root of mcp.bloodwork.sh (mcp.localhost:8710 in dev) and the site with the
// Worker's own routes everywhere else, each an `HttpRouter` (src/routes.ts; the dev seams, src/devRoutes.ts, only
// under `alchemy dev`), on one layer of the Worker's services (src/services.ts). The script runs before the assets for
// the paths bloodwork-site's WORKER_FIRST names (alchemy.run.ts), so the MCP host's `/` reaches it; every path without
// an asset (quotes, webhooks) does anyway. The cron (`scheduled`) retries webhook deliveries every 5 minutes and,
// hourly, rechecks orders at the lab (src/webhooks.ts `recheckOrders`), sends the reminder and expiring-quote emails
// (src/reminders.ts) and runs retention.
import { MCP_URL } from "bloodwork-site/src/content.ts"
import { env } from "cloudflare:workers"
import { coldStart } from "cold-start"
import { Context, Effect, Layer, ManagedRuntime, Predicate, Scheduler } from "effect"
import { Worker, WorkerConfig, WorkerEnvironment } from "effect-cf"
import { HttpEffect, HttpRouter, HttpServerResponse } from "effect/http"
import { DevRoutes } from "./devRoutes.ts"
import { redeliver } from "./events.ts"
import { DevMode } from "./mode.ts"
import { remind } from "./reminders.ts"
import { retention } from "./retention.ts"
import { McpEndpoint, mcpHostRoutes, nativeRequest, NoEndpoint, SitePages, WorkerRoutes } from "./routes.ts"
import { WorkerServices } from "./services.ts"
import { recheckOrders } from "./webhooks.ts"

/** The MCP server's own host when it isn't `mcp.` the site's (the dev tunnel's mcp-dev.bloodwork.sh; content.ts `MCP_URL`). */
const MCP_HOST = new URL(MCP_URL).hostname

const isMcpHost = (url: URL) => url.hostname.startsWith("mcp.") || url.hostname === MCP_HOST

/** The response's `X-Robots-Tag`: its own, or the web `Response`'s it passes through (src/routes.ts `respond`). */
const robotsTag = (response: HttpServerResponse.HttpServerResponse) =>
  response.headers["x-robots-tag"] ??
  (Predicate.isTagged(response.body, "Raw") && response.body.body instanceof Response
    ? response.body.body.headers.get("x-robots-tag")
    : null)

/**
 * bloodwork.sh runs in sandbox mode, so nothing the Worker answers is indexed but the homepage: not the other pages,
 * twins, agent files, or quotes, nor anything on the MCP host. Applied to every response, a failure's too; one that
 * already says noindex (a markdown twin's "noindex, follow") keeps its own.
 */
const noindexed =
  (indexed: boolean): HttpEffect.PreResponseHandler =>
  (_, response) =>
    Effect.succeed(
      indexed || robotsTag(response)?.includes("noindex")
        ? response
        : HttpServerResponse.setHeader(response, "X-Robots-Tag", "noindex")
    )

/** The request to the MCP host's router or the site's, by its host; a failure no route answered is logged. */
const dispatch = <E1, R1, E2, R2>(
  mcp: Effect.Effect<HttpServerResponse.HttpServerResponse, E1, R1>,
  site: Effect.Effect<HttpServerResponse.HttpServerResponse, E2, R2>
) =>
  Effect.gen(function* () {
    const url = new URL((yield* nativeRequest).url)
    const onMcpHost = isMcpHost(url)
    const handler = noindexed(url.pathname === "/" && !onMcpHost)

    return yield* onMcpHost
      ? HttpEffect.withPreResponseHandler(mcp, handler)
      : HttpEffect.withPreResponseHandler(site, handler)
  }).pipe(
    Effect.tapCause((cause) =>
      Effect.flatMap(nativeRequest, (request) =>
        Effect.logError(`${request.method} ${new URL(request.url).pathname} failed`, cause)
      )
    )
  )

/**
 * Builds a handler's two routers, with the MCP server, in the isolate's first request, for it to keep. The MCP
 * server's background fibers run on microtasks, never on a timer set in that request, which workerd drops once the
 * request ends.
 */
const onFirstRequest = Effect.provideService(Scheduler.Scheduler, new Scheduler.MixedScheduler("sync"))

const workerApp = Effect.all([
  HttpRouter.toHttpEffect(Layer.unwrap(Effect.map(McpEndpoint, mcpHostRoutes))),
  HttpRouter.toHttpEffect(Layer.mergeAll(SitePages, WorkerRoutes, DevRoutes))
]).pipe(
  Effect.map(([mcp, site]) => dispatch(mcp, site)),
  onFirstRequest
)

/** The Worker's handler: the MCP host with its endpoint, and the site with the Worker's routes and the dev seams. */
class WorkerApp extends Context.Service<WorkerApp, Effect.Success<typeof workerApp>>()("bloodwork/WorkerApp") {
  static readonly make = workerApp

  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provideMerge(WorkerServices))
}

const siteApp = Effect.all([
  HttpRouter.toHttpEffect(mcpHostRoutes(NoEndpoint)),
  HttpRouter.toHttpEffect(SitePages)
]).pipe(
  Effect.map(([mcp, site]) => dispatch(mcp, site)),
  onFirstRequest
)

/**
 * The handler of the site's own build (prerendering, and the site e2e's `vite preview`), which binds `ASSETS` alone,
 * where the Worker's services can't be built: the site, and on the MCP host its Server Card and redirect, no endpoint.
 */
class SiteApp extends Context.Service<SiteApp, Effect.Success<typeof siteApp>>()("bloodwork/SiteApp") {
  static readonly make = siteApp

  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provideMerge(DevMode.layer))
}

const build = coldStart()

/** Tells cold-start the handler is built, then runs it. */
const built = <A, E, R>(handle: Effect.Effect<A, E, R>) => Effect.andThen(Effect.sync(build.built), handle)

const worker = Worker.makeFetchHandler(WorkerApp.layer, { fetch: Effect.flatMap(WorkerApp, built) })

const site = Worker.makeFetchHandler(SiteApp.layer, { fetch: Effect.flatMap(SiteApp, built) })

/** Webhook deliveries are retried on this cron (alchemy.run.ts); the other one, hourly, sends reminders and runs retention too. */
const REDELIVERY_CRON = "*/5 * * * *"

/**
 * The cron's runtime: the Worker's services on its environment, built once per isolate. effect-cf has no scheduled
 * handler, so this is the one runtime the Worker makes itself.
 */
const cron = ManagedRuntime.make(
  WorkerServices.pipe(Layer.provide(WorkerConfig.providerLayer), Layer.provide(Layer.succeed(WorkerEnvironment)(env)))
)

/** One cron run: redelivery, and hourly the rechecks, reminders and retention. */
const scheduled = Effect.fn("cron")(function* (controller: ScheduledController) {
  const redelivered = yield* redeliver()

  if (redelivered > 0) yield* Effect.log(`events: delivered for ${redelivered} quotes`)

  if (controller.cron === REDELIVERY_CRON) return
  yield* Effect.log(`tracking: rechecked ${yield* recheckOrders(controller.scheduledTime)} orders`)
  yield* Effect.log("reminders", yield* remind(controller.scheduledTime))
  yield* Effect.log("retention", yield* retention(controller.scheduledTime))
})

export default {
  fetch: build.fetch((request: Request, bindings: Cloudflare.Env, context: ExecutionContext) =>
    ("DB" in bindings ? worker : site).fetch(request, bindings, context)
  ),
  scheduled: (controller: ScheduledController) => cron.runPromise(scheduled(controller))
}
