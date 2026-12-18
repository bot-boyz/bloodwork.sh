// One still per scene, a second before it ends (when everything in it is on screen), to out/stills/: the frames to
// check the picture with, without rendering the whole video. Bundles once, then renders each still from the bundle.
import { FPS, SCENES, startOf } from "../src/timeline"

const ROOT = new URL("..", import.meta.url).pathname

const bundle = Bun.spawnSync(["bunx", "remotion", "bundle", "src/index.ts", "--out-dir", "out/bundle"], {
  cwd: ROOT,
  stdio: ["inherit", "inherit", "inherit"]
})

if (bundle.exitCode !== 0) process.exit(bundle.exitCode)

for (const [i, scene] of SCENES.entries()) {
  const frame = Math.round((startOf(scene.id) + scene.seconds - 1) * FPS)
  const out = `out/stills/${String(i + 1).padStart(2, "0")}-${scene.id}.png`

  const still = Bun.spawnSync(["bunx", "remotion", "still", "out/bundle", "bloodwork", out, `--frame=${frame}`], {
    cwd: ROOT,
    stdio: ["inherit", "inherit", "inherit"]
  })

  if (still.exitCode !== 0) process.exit(still.exitCode)
}
