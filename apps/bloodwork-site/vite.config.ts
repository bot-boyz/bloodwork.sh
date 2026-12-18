// bloodwork.sh's site as a TanStack Start app, built into apps/bloodwork's Worker (its `main`, which wraps Start's
// handler: apps/bloodwork/src/index.ts). alchemy's `Cloudflare.Website.Vite` (apps/bloodwork/alchemy.run.ts) injects
// its Cloudflare plugin into `alchemy dev` and `alchemy deploy`; a standalone `vite build` / `vite preview` (the site
// e2e) gets the same plugin from here. Start prerenders through `vite.preview`, which reads this file afresh and so
// never sees alchemy's injected plugin: while prerendering it's added here too, so the pages render in workerd.
import { existsSync, readFileSync } from "node:fs"
import { Assets } from "@alchemy.run/cloudflare-runtime/core/bindings"
import cloudflare from "@alchemy.run/cloudflare-runtime/vite"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import wgsl from "@vgpu/wgsl/loader-vite"
import react from "@vitejs/plugin-react"
import { cn } from "cn/vite"
import { defineConfig } from "vite"
import { COMPATIBILITY_DATE } from "../../stacks.ts"
import { ORIGIN, PRERENDERED, WORKER_FIRST } from "./pages.ts"
import { widget } from "./vite.widget.config.ts"

/** The Worker's entry, from this Vite root (alchemy.run.ts passes the same). */
const WORKER_MAIN = "../bloodwork/src/index.ts"

const injected = process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED === "1"

const prerendering = process.env.TSS_PRERENDERING === "true"

// public/_headers, which a deploy uploads with the assets; the preview applies it too.
const headers = new URL("./dist/client/_headers", import.meta.url).pathname

export default defineConfig({
  // The dev server through apps/bloodwork's named tunnel (tunnel.run.ts): `bun run dev:tunnel`.
  server: { allowedHosts: ["dev.bloodwork.sh", "mcp-dev.bloodwork.sh"] },
  plugins: [
    // The MCP App (build/widget.html), which the Worker imports.
    widget(),
    injected && !prerendering
      ? null
      : cloudflare({
          main: WORKER_MAIN,
          compatibilityDate: COMPATIBILITY_DATE,
          worker: {
            name: "bloodwork",
            bindings: [Assets.local("ASSETS")],
            assets: {
              runWorkerFirst: [...WORKER_FIRST],
              ...(existsSync(headers) ? { headers: readFileSync(headers, "utf8") } : {})
            }
          }
        }),
    tanstackStart({
      // Every public page and agent file, written into the client build as static files the Worker serves from its
      // assets (pages.ts). `/tests/apob` is written as tests/apob.html, so assets serve it without a trailing slash.
      // The sitemap (Start writes sitemap.xml into the client build) lists the homepage, the one indexed page.
      pages: [...PRERENDERED].sort().map((path) => ({ path, sitemap: { exclude: path !== "/" } })),
      sitemap: { host: ORIGIN },
      prerender: { enabled: true, autoSubfolderIndex: false, autoStaticPathsDiscovery: false, crawlLinks: false },
      // Each page's own stylesheet in its <head>, so the first paint waits on no request but the page's.
      server: { build: { inlineCss: true } }
    }),
    react(),
    tailwindcss(),
    wgsl({ minify: true }),
    // Writes src/lib/cn-tables.ts: `cn`'s merge tables for the classes the site uses (src/lib/utils.ts).
    cn({ content: ["src/**/*.{ts,tsx}"], out: "src/lib/cn-tables.ts" })
  ],
  // Fonts stay files (hashed, cached for good), never data: URIs in a stylesheet.
  build: {
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
    // One stylesheet, which Start inlines into every page: a chunk with CSS of its own would have Vite's preloader
    // fetch it as a <link> when the chunk loads, though the page already has it inline.
    cssCodeSplit: false
  },
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } }
})
