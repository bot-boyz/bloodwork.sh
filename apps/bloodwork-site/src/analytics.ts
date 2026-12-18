// The pages' own events, sent through Pirsch's pa.js (added by `usePirsch` when the build has a Pirsch code:
// pirsch.ts), which also counts the page views, outbound links and downloads. Until pa.js has loaded, or where it's
// blocked, an event is dropped. Meta is JSON, never anything personal.

import { useEffect } from "react"
import { PIRSCH, PIRSCH_CODE } from "../pirsch"

declare global {
  // pa.js's global.
  var pirschInit: (() => void) | undefined

  var pirsch:
    | ((
        name: string,
        options?: { readonly meta?: Readonly<Record<string, string | number | boolean>> }
      ) => Promise<void>)
    | undefined
}

/**
 * Sends an event: `scrolled {path}` (scrolled.ts), `prompt_copied {where}` (SetupPrompt, StickyCopy),
 * `install_opened {client}`, `install_command_copied {client}`, `install_link_clicked {client}` (ClientInstalls), and
 * on the catalog pages `prompt_copied {where: "catalog"}` (labTests/TestPage.tsx), in a guide's `{setup}` block
 * `prompt_copied {where: "article"}`, and on the calculators
 * `prompt_copied {where: "tool_panel" | "tool_ask"}` and `calculated {tool}` (tools/ToolPage.tsx).
 */
export const track = (name: string, meta: Readonly<Record<string, string | number | boolean>> = {}) => {
  globalThis.pirsch?.(name, { meta }).catch(() => undefined)
}

/**
 * Adds pa.js once the page has hydrated (so the first screen waits on nothing of Pirsch's), when the build has a
 * Pirsch code; the homepage, the catalog pages use it. pa.js wires its listeners on
 * DOMContentLoaded, which has passed by then, so it's called once loaded.
 */
export const usePirsch = () =>
  useEffect(() => {
    if (!PIRSCH_CODE || document.getElementById("pianjs")) return
    const script = Object.assign(document.createElement("script"), { src: `${PIRSCH}/pa.js`, id: "pianjs" })
    script.dataset.code = PIRSCH_CODE
    script.onload = () => globalThis.pirschInit?.()
    document.head.append(script)
  }, [])
