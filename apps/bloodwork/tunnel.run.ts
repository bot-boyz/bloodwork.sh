// The named Cloudflare Tunnel that puts the local dev stack (`bun run dev:tunnel`, sandbox mode) on
// dev.bloodwork.sh and mcp-dev.bloodwork.sh (one level down, so the zone's *.bloodwork.sh certificate covers it), for
// the e2es that real hosts (claude.ai, ChatGPT) drive: their servers fetch llms.txt and call the MCP from the internet.
// A quick tunnel won't do: trycloudflare.com refuses Claude's and ChatGPT's fetchers, and Claude won't act on a
// throwaway domain. Deployed once by hand (`bun run deploy:tunnel`); the connector
// runs on the developer's machine with the tunnel's token (`bun run tunnel`).
//
// Both hostnames reach the dev server with `Host: localhost:8710` (Vite refuses any other host); cloudflared passes
// the public hostname in X-Forwarded-Host, which the dev server builds the Worker's URL from, so src/index.ts routes
// mcp-dev.bloodwork.sh to the MCP (bloodwork-site's content.ts `MCP_URL`).

import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import * as Output from "alchemy/Output"
import { Effect } from "effect"
import { DEV_MCP_ORIGIN, DEV_ORIGIN, DEV_PORT } from "./bindings.ts"

/** bloodwork.sh's zone. */
const ZONE_ID = "e8d6ce409addc73dbb723f7bfcf9eb44"

/**
 * Never cache the dev hosts at the edge: Cloudflare caches .txt and other static extensions for hours by default, so
 * an llms.txt edit wouldn't reach the hosts. The zone had no cache-settings rules, so this phase holds only this one.
 */
const noEdgeCache = (hosts: ReadonlyArray<string>) =>
  Cloudflare.Ruleset.Ruleset("BloodworkDevNoCache", {
    zone: Cloudflare.Zone.Zone.lookup({ name: "bloodwork.sh" }),
    phase: "http_request_cache_settings",
    rules: [
      {
        description: "No edge cache on the dev tunnel's hosts",
        expression: `http.host in {${hosts.map((host) => `"${host}"`).join(" ")}}`,
        action: "set_cache_settings",
        action_parameters: { cache: false }
      }
    ]
  })

export default Alchemy.Stack(
  "bloodwork-tunnel",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const site = new URL(DEV_ORIGIN).host
    const mcp = new URL(DEV_MCP_ORIGIN).host
    const hosts = [site, mcp]

    const origin = {
      service: `http://localhost:${DEV_PORT}`,
      originRequest: { httpHostHeader: `localhost:${DEV_PORT}` }
    }

    const tunnel = yield* Cloudflare.Tunnel.Tunnel("BloodworkDevTunnel", {
      ingress: [...hosts.map((hostname) => ({ hostname, ...origin })), { service: "http_status:404" }]
    })

    const content = Output.interpolate`${tunnel.tunnelId}.cfargotunnel.com`

    for (const [id, name] of [
      ["BloodworkDevSite", site],
      ["BloodworkDevMcp", mcp]
    ] as const)
      yield* Cloudflare.DNS.Record(id, { zoneId: ZONE_ID, name, type: "CNAME", content, proxied: true })

    yield* noEdgeCache(hosts)

    return { tunnelId: tunnel.tunnelId }
  })
)
