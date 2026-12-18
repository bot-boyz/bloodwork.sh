// `bun run video -- --bucket <R2 bucket name> <render.mp4>`: encodes the homepage's video, uploads it (src/video.ts
// serves it) and writes its poster into the site's assets. The render is apps/bloodwork-video's with the voice-over
// mixed in.
// 1. ffmpeg: 1080p H.264 at CRF 20 (`-tune animation`, for its flat colour and text), AAC, `faststart`, so playback
//    starts before the whole file has loaded; about 10 MB for the 1:44 cut.
// 2. The poster: the frame at 0:20 (the architecture diagram), as WebP (`cwebp`), into bloodwork-site's
//    public/video/, so the page loads it as an asset, with no Worker or bucket behind it.
// 3. Uploads the video with `cf r2 objects put` (signed in). The bucket's name is alchemy's (BloodworkMedia in
//    bindings.ts; `cf r2 buckets list` shows it). The encode lands in .video/ (gitignored).
// Needs ffmpeg and cwebp (`brew install ffmpeg webp`).
import { mkdir } from "node:fs/promises"
import { parseArgs } from "node:util"

/** Runs a command, inheriting the terminal; a failure ends the script. */
const run = async (cmd: Array<string>) => {
  const code = await Bun.spawn(cmd, { stdio: ["inherit", "inherit", "inherit"] }).exited

  if (code !== 0) throw new Error(`${cmd[0]} exited with ${code}`)
}

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: { bucket: { type: "string" } },
  allowPositionals: true
})

const bucket = values.bucket

const source = positionals[0]

if (!bucket || !source) throw new Error("usage: bun run video -- --bucket <R2 bucket name> <render.mp4>")

const OUT = ".video"

await mkdir(OUT, { recursive: true })

const ffmpeg = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]

await run([
  ...ffmpeg,
  ...["-i", source, "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-tune", "animation", "-pix_fmt", "yuv420p"],
  ...["-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", `${OUT}/bloodwork.mp4`]
])

await run([...ffmpeg, "-ss", "20", "-i", `${OUT}/bloodwork.mp4`, "-frames:v", "1", `${OUT}/poster.png`])

await run([
  ...["cwebp", "-quiet", "-q", "80", `${OUT}/poster.png`],
  ...["-o", "../bloodwork-site/public/video/bloodwork-poster.webp"]
])

await run([
  ...["cf", "r2", "objects", "put", "video/bloodwork.mp4", "--bucket-name", bucket],
  ...["--file", `${OUT}/bloodwork.mp4`, "--content-type", "video/mp4"]
])
