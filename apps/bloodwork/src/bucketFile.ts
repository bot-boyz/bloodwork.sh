// An R2 object as a GET/HEAD answer: by byte range (206) when the request asks for one, R2 evaluating the request's
// conditionals, with `extra` (CORS, cache, type) over the object's own metadata. The picker's map files (src/maps.ts)
// and the homepage's video (src/video.ts) are served through it, from their buckets as effect-cf's R2 clients.
import { Effect, Option } from "effect"
import { R2 } from "effect-cf"

/** The picker's map files (`MAPS`, bindings.ts). */
export class Maps extends R2.Tag<Maps>()("bloodwork/Maps") {}

/** The homepage's video (`MEDIA`, bindings.ts). */
export class Media extends R2.Tag<Media>()("bloodwork/Media") {}

/** The 206's `Content-Range` and `Content-Length` for the part of `object` R2 read. */
const partOf = (object: R2Object, range: R2Range) => {
  const offset = "offset" in range ? (range.offset ?? 0) : "suffix" in range ? object.size - range.suffix : 0
  const length = "length" in range ? (range.length ?? object.size - offset) : object.size - offset

  return { range: `bytes ${offset}-${offset + length - 1}/${object.size}`, length }
}

/**
 * `key` in `bucket`, answered for `request`; `None` when there's no such object. A conditional request whose condition
 * failed gets R2's metadata without a body: a 412.
 */
export const bucketFile = Effect.fn("bucketFile")(function* (
  bucket: R2.R2Client,
  key: string,
  request: Request,
  extra: Headers
) {
  const found = yield* bucket.get(key, { range: request.headers, onlyIf: request.headers })

  if (Option.isNone(found)) return Option.none<Response>()
  const object = found.value
  const headers = new Headers()
  object.writeHttpMetadata(headers)

  for (const [name, value] of extra) headers.set(name, value)
  headers.set("etag", object.httpEtag)
  headers.set("accept-ranges", "bytes")

  if (!("body" in object)) return Option.some(new Response(null, { status: 412, headers }))
  const body = request.method === "HEAD" ? null : object.body

  if (object.range && request.headers.has("range")) {
    const part = partOf(object, object.range)
    headers.set("content-range", part.range)
    headers.set("content-length", String(part.length))

    return Option.some(new Response(body, { status: 206, headers }))
  }

  headers.set("content-length", String(object.size))

  return Option.some(new Response(body, { headers }))
})
