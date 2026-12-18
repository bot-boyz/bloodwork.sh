// The MCP App (src/widget/main.tsx) as one self-contained HTML file, build/widget.html, which apps/bloodwork's MCP
// server imports and serves as its `ui://` resource: the script, the stylesheet, Plex and MapLibre (its worker as a
// blob URL) are all inline, since a host frames the resource's HTML alone. Only the map's tiles, glyphs and sprites
// load from bloodwork.sh (`/maps/*`). The server writes the origin into the `bloodwork-origin` meta when it serves the
// page. vite.config.ts builds it before the site, and rebuilds it on changes under `alchemy dev`.
import { readFile } from "node:fs/promises"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { build, defineConfig, type InlineConfig, type Plugin } from "vite"

const ROOT = new URL(".", import.meta.url).pathname

/** MapLibre's worker, which SiteMap's maplibre.ts imports as a `?url`, as a blob URL of its inlined code. */
const inlineMaplibreWorker = (): Plugin => ({
  name: "bloodwork:inline-maplibre-worker",
  enforce: "pre",
  resolveId: (id) => (/maplibre-gl-worker\.mjs\?url$/.test(id) ? "\0maplibre-worker-url" : undefined),
  async load(id) {
    if (id !== "\0maplibre-worker-url") return undefined
    const resolved = await this.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs", `${ROOT}src/booking/maplibre.ts`)

    if (!resolved) throw new Error("maplibre-gl's worker wasn't found")
    const code = await readFile(resolved.id, "utf8")

    return `export default URL.createObjectURL(new Blob([${JSON.stringify(code)}], { type: "text/javascript" }))`
  }
})

// An inlined <script> or <style> ends at the first `</script` or `</style` in its text, even inside a string.
const inlineSafe = (code: string, tag: string) => code.replaceAll(`</${tag}`, `<\\/${tag}`)

/** Replaces the build's script and stylesheet with one HTML page holding both, once Vite has emitted the stylesheet. */
const singleFile = (): Plugin => ({
  name: "bloodwork:single-file",
  apply: "build",
  enforce: "post",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      let script = ""
      let style = ""

      for (const [name, output] of Object.entries(bundle)) {
        if (output.type === "chunk") script += output.code
        else if (name.endsWith(".css")) style += String(output.source)
        else throw new Error(`widget build: ${name} wasn't inlined`)

        delete bundle[name]
      }

      this.emitFile({
        type: "asset",
        fileName: "widget.html",
        source: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="bloodwork-origin" content="__BLOODWORK_ORIGIN__" />
<title>bloodwork.sh</title>
<style>${inlineSafe(style, "style")}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${inlineSafe(script, "script")}</script>
</body>
</html>
`
      })
    }
  }
})

/**
 * The widget's build, inline: a config file loaded from inside the site's dev server would restart it. No public/ (the
 * site's; the widget carries everything it needs). build/ holds only widget.html, overwritten in place (never emptied),
 * so a watching dev server sees one change per build. Fonts and images inline as data: URIs, MapLibre's chunk into the
 * one script.
 */
const widgetConfig = (watch = false): InlineConfig => ({
  configFile: false,
  root: ROOT,
  logLevel: "warn",
  publicDir: false,
  plugins: [inlineMaplibreWorker(), react(), tailwindcss(), singleFile()],
  resolve: { alias: { "@": `${ROOT}src` } },
  build: {
    outDir: "build",
    emptyOutDir: false,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: {
      input: `${ROOT}src/widget/main.tsx`,
      output: { codeSplitting: false }
    },
    ...(watch ? { watch: {} } : {})
  }
})

/** The dev server's watching build: one per process, though Vite reloads this file on each restart of its server. */
const WATCHING = Symbol.for("bloodwork/widget-watch")

const watchWidget = async () => {
  const watcher = await build(widgetConfig(true))

  if (!("on" in watcher)) return
  await new Promise<void>((done) =>
    watcher.on("event", (event) => {
      if (event.code === "END" || event.code === "ERROR") done()
    })
  )
}

/**
 * For the site's vite.config.ts: builds the widget before the site's build (once, though Start builds several
 * environments), and under a dev server keeps rebuilding it as its files change; the Worker imports the HTML with
 * `?raw`, so Vite reloads it with each new build.
 */
export const widget = (): Plugin => {
  let command: "build" | "serve" = "build"
  let built: Promise<unknown> | undefined

  return {
    name: "bloodwork:widget",
    config: (_, env) => {
      command = env.command
    },
    buildStart: async () => {
      if (command === "build") await (built ??= build(widgetConfig()))
    },
    configureServer: async () => {
      // SAFETY: WATCHING is this module's own key on globalThis, only ever set to watchWidget's promise.
      const global = globalThis as { [WATCHING]?: Promise<void> }
      await (global[WATCHING] ??= watchWidget())
    }
  }
}

export default defineConfig(widgetConfig())
