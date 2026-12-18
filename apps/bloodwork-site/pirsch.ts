/// <reference types="vite/client" />
// Pirsch's pa.js for the site's pages (page views, outbound links, downloads, and the pages' events: src/analytics.ts),
// when the build is given the bloodwork.sh site's identification code (`VITE_PIRSCH_CODE`, which apps/bloodwork's stack
// passes from `BLOODWORK_PIRSCH_CODE`); without one, no analytics and no Pirsch in the CSP (security/headers.ts). The
// pages add pa.js once they've hydrated (src/analytics.ts `usePirsch`), so the first screen waits on nothing of
// Pirsch's; it counts the view as it runs and wires its listeners in `pirschInit` on DOMContentLoaded, which has
// passed by then, so the page calls it. pa.js ignores localhost.

export { PIRSCH } from "./security/headers"

export const PIRSCH_CODE: string | undefined = import.meta.env.VITE_PIRSCH_CODE || undefined

if (PIRSCH_CODE && !/^[\w-]+$/.test(PIRSCH_CODE)) throw new Error("VITE_PIRSCH_CODE isn't a Pirsch identification code")
