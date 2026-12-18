// `bun run maps -- --bucket <R2 bucket name>`: builds and uploads the appointment picker's map (src/maps.ts serves it).
// 1. `pmtiles extract` cuts the US (the lower 48, Alaska and Hawaii) at zoom 15 out of Protomaps' newest planet build,
//    reading only the byte ranges it needs: about 20 GB. Needs the `pmtiles` CLI (`brew install pmtiles`).
// 2. Downloads Protomaps' glyphs (Noto Sans, the fonts the basemap style names) and the dark sprite sheet.
// 3. Copies all of it to the bucket with rclone (`brew install rclone`) over R2's S3 API, since the PMTiles file is far
//    past what one API upload takes. Its S3 key comes from an account API token the script creates through the `cf`
//    CLI (signed in), scoped to reading and writing that one bucket's objects for a day, and deletes once the copy ends.
// The bucket's name is alchemy's (BloodworkMaps in bindings.ts; `cf r2 buckets list` shows it). Files land in
// .maps/ (gitignored); the extract is reused on a rerun.
import { mkdir } from "node:fs/promises"
import { parseArgs } from "node:util"

/** Runs a command, inheriting the terminal; a failure ends the script. */
const run = async (cmd: Array<string>, env: Record<string, string> = {}) => {
  const code = await Bun.spawn(cmd, { stdio: ["inherit", "inherit", "inherit"], env: { ...process.env, ...env } })
    .exited

  if (code !== 0) throw new Error(`${cmd[0]} exited with ${code}`)
}

/** Runs a `cf` command and answers its JSON (the API's `result` when it's wrapped in one), as `A`. */
const cf = async <A>(args: Array<string>, env: Record<string, string> = {}): Promise<A> => {
  const child = Bun.spawn(["cf", ...args], { stdout: "pipe", stderr: "inherit", env: { ...process.env, ...env } })
  const text = await new Response(child.stdout).text()

  if ((await child.exited) !== 0) throw new Error(`cf ${args.slice(0, 3).join(" ")} failed`)
  const json: { result?: A } & A = JSON.parse(text)

  return json.result ?? json
}

const { values } = parseArgs({ args: Bun.argv.slice(2), options: { bucket: { type: "string" } } })

const bucket = values.bucket

if (!bucket) throw new Error("--bucket <R2 bucket name> is required (`cf r2 buckets list` shows BloodworkMaps' name)")

const OUT = ".maps"

await mkdir(`${OUT}/sprites`, { recursive: true })

// The lower 48, Alaska and Hawaii, as [west, south, east, north].
const BOXES = [
  [-125, 24.4, -66.8, 49.5],
  [-170, 51, -129.9, 71.5],
  [-160.6, 18.8, -154.7, 22.4]
] as const

const region = {
  type: "MultiPolygon",
  coordinates: BOXES.map(([w, s, e, n]) => [
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s]
    ]
  ])
}

await Bun.write(`${OUT}/us.geojson`, JSON.stringify(region))

if (!(await Bun.file(`${OUT}/us.pmtiles`).exists())) {
  // Protomaps' list of published builds, oldest first; a day's build appears a day or two later.
  const response = await fetch("https://build-metadata.protomaps.dev/builds.json")

  if (!response.ok) throw new Error(`Protomaps' builds list: ${response.status}`)
  const builds: Array<{ key: string }> = await response.json()
  const newest = builds.at(-1)?.key

  if (!newest) throw new Error("Protomaps lists no builds")

  await run([
    "pmtiles",
    "extract",
    `https://build.protomaps.com/${newest}`,
    `${OUT}/us.pmtiles`,
    `--region=${OUT}/us.geojson`,
    "--maxzoom=15",
    "--download-threads=8"
  ])
}

const ASSETS = "https://raw.githubusercontent.com/protomaps/basemaps-assets/main"

const FONTS = ["Noto Sans Regular", "Noto Sans Medium", "Noto Sans Italic"]

// The glyph ranges a US map's labels use: Basic Latin through Latin Extended-B, and general punctuation.
const RANGES = ["0-255", "256-511", "8192-8447"]

const ASSET_FILES = [
  ...FONTS.flatMap((font) => RANGES.map((range) => `fonts/${font}/${range}.pbf`)),
  ...["dark.json", "dark.png", "dark@2x.json", "dark@2x.png"].map((name) => `sprites/${name}`)
]

// Glyphs and sprites are a few hundred KB together, so they're fetched afresh on every run.
await Promise.all(
  ASSET_FILES.map(async (file) => {
    const source = file.startsWith("sprites/") ? `sprites/v4/${file.slice("sprites/".length)}` : file
    const response = await fetch(`${ASSETS}/${source.split("/").map(encodeURIComponent).join("/")}`)

    if (!response.ok) throw new Error(`${file}: ${response.status}`)
    await Bun.write(`${OUT}/${file}`, response)
  })
)

// `cf accounts list` answers the signed-in user's accounts.
const [account] = await cf<Array<{ id: string }>>(["accounts", "list"])

if (!account) throw new Error("cf is signed in to no account")

const env = { CLOUDFLARE_ACCOUNT_ID: account.id }

/** Workers R2 Storage Bucket Item Read and Write: rclone lists the bucket before it copies. */
const BUCKET_ITEM_READ = "6a018a9f2fc74eb6b293b0c548f38b39"

const BUCKET_ITEM_WRITE = "2efd5506f9c8494dacb1fa10a3e7d5b6"

const policies = [
  {
    effect: "allow",
    permission_groups: [{ id: BUCKET_ITEM_READ }, { id: BUCKET_ITEM_WRITE }],
    resources: { [`com.cloudflare.edge.r2.bucket.${account.id}_default_${bucket}`]: "*" }
  }
]

// Creating a token answers its id and its value, once.
const token = await cf<{ id: string; value: string }>(
  [
    "accounts",
    "tokens",
    "create",
    "--name",
    `bloodwork maps upload ${new Date().toISOString().slice(0, 10)}`,
    "--expires-on",
    new Date(Date.now() + 86_400_000).toISOString().replace(/\.\d+Z$/, "Z"),
    "--policies",
    JSON.stringify(policies)
  ],
  env
)

try {
  // R2's S3 key for an API token: the token's id, and the SHA-256 of its value.
  const secret = new Bun.CryptoHasher("sha256").update(token.value).digest("hex")

  // A new token takes a few seconds to reach R2.
  await Bun.sleep(15_000)

  await run([
    "rclone",
    "copy",
    OUT,
    `:s3:${bucket}`,
    "--exclude",
    "us.geojson",
    "--exclude",
    "*.log",
    "--s3-provider=Cloudflare",
    `--s3-access-key-id=${token.id}`,
    `--s3-secret-access-key=${secret}`,
    `--s3-endpoint=https://${account.id}.r2.cloudflarestorage.com`,
    "--s3-no-check-bucket",
    "--s3-chunk-size=64M",
    "--s3-upload-concurrency=8",
    "--progress"
  ])
} finally {
  await cf<{ id: string }>(["accounts", "tokens", "delete", token.id, "--force"], env)
}

const { size } = Bun.file(`${OUT}/us.pmtiles`)

console.log(`Uploaded us.pmtiles (${(size / 1e9).toFixed(1)} GB), glyphs and sprites to ${bucket}.`)
