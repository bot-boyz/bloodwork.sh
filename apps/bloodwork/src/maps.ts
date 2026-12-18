// The appointment picker's map files, from the `MAPS` R2 bucket (uploaded by `bun run maps`, scripts/maps.ts):
// `/maps/us.pmtiles` (a Protomaps basemap of the US as one PMTiles file, read by byte range), its glyphs
// (`/maps/fonts/<fontstack>/<range>.pbf`) and sprites (`/maps/sprites/<name>.{json,png}`). Served from bloodwork.sh so
// the patient's map shows where they are to no third party; any origin may read them (the MCP App's sandboxed frame
// has its own), and every file is immutable, so each is cached for a day at the edge and in the browser.

import { Effect, Option } from "effect"
import { bucketFile, Maps } from "./bucketFile.ts"

const TYPES: Record<string, string> = {
  pmtiles: "application/octet-stream",
  pbf: "application/x-protobuf",
  json: "application/json",
  png: "image/png"
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "range, if-match",
  "access-control-expose-headers": "etag, content-range, content-length, accept-ranges"
}

const notFound = () => new Response("Not found", { status: 404, headers: CORS })

/** `GET`/`HEAD /maps/<key>`, and CORS's preflight. */
export const mapFile = Effect.fn("maps.mapFile")(function* (request: Request, url: URL) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })

  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 })
  const key = decodeURIComponent(url.pathname.slice("/maps/".length))

  if (!key || key.includes("..")) return notFound()
  const headers = new Headers(CORS)
  headers.set("cache-control", "public, max-age=86400")
  headers.set("content-type", TYPES[key.split(".").at(-1) ?? ""] ?? "application/octet-stream")

  return Option.getOrElse(yield* bucketFile(yield* Maps, key, request, headers), notFound)
})
