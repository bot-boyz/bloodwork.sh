// The homepage's video (bloodwork-site's src/sections/Video.tsx), from the `MEDIA` R2 bucket (uploaded by `bun run
// video`, scripts/video.ts): `/video/bloodwork.mp4`. Read by byte range, which Safari needs to play it. Its poster is a
// site asset (public/video/), which answers before the Worker.

import { Effect, Option } from "effect"
import { bucketFile, Media } from "./bucketFile.ts"

const TYPES: Record<string, string> = { mp4: "video/mp4" }

const notFound = () => new Response("Not found", { status: 404 })

/** `GET`/`HEAD /video/<key>`. */
export const videoFile = Effect.fn("video.videoFile")(function* (request: Request, url: URL) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 })
  const key = url.pathname.slice(1)
  const type = TYPES[key.split(".").at(-1) ?? ""]

  if (!type || key.includes("..")) return notFound()
  const headers = new Headers({ "content-type": type, "cache-control": "public, max-age=86400" })

  return Option.getOrElse(yield* bucketFile(yield* Media, key, request, headers), notFound)
})
