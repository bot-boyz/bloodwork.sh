// The MCP Server Card (SEP-2127, github.com/modelcontextprotocol/ext-server-card): the registry entry (server.json) in
// the card's shape, at the location the extension reserves, `<streamable-http-url>/server-card`, so
// https://mcp.bloodwork.sh/server-card. bloodwork-site's /.well-known/ai-catalog.json points discovery at it. Public
// metadata: open CORS, an hour's cache and an ETag, as the extension asks.

import { Effect } from "effect"
import { Digest } from "effect/crypto"
import server from "../server.json"

const BODY = `${JSON.stringify(
  {
    $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
    name: server.name,
    version: server.version,
    description: server.description,
    title: server.title,
    websiteUrl: server.websiteUrl,
    icons: server.icons,
    remotes: server.remotes
  },
  null,
  2
)}\n`

/** The card's ETag: the first half of its SHA-256, in hex. */
const etag = Effect.flatMap(Digest.Digest, (digest) =>
  Effect.map(digest.digestHex(Digest.sha256, new TextEncoder().encode(BODY)), (hash) => `"${hash.slice(0, 32)}"`)
)

/** `GET /server-card` on the MCP host: the card, or a 304 for a request that has it. */
export const serverCard = Effect.fn("serverCard")(function* (request: Request) {
  const headers = {
    "Content-Type": "application/mcp-server-card+json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
    "Access-Control-Expose-Headers": "ETag",
    "Cache-Control": "public, max-age=3600",
    ETag: yield* etag
  }

  return request.headers.get("if-none-match") === headers.ETag
    ? new Response(null, { status: 304, headers })
    : new Response(BODY, { headers })
})
