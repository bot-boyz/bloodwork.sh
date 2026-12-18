// The homepage's head (routes/index.tsx) and the facts its markdown twin opens with (ai/files.tsx).
import { MCP_URL, ORIGIN } from "./content"
import { pageHead } from "./head"

export const HOME = {
  path: "/",
  markdown: "/index.md",
  title: "Agent-first lab testing | bloodwork.sh",
  description:
    "Agent-first lab testing at Quest and Labcorp, as a sandbox demo: your agent books, pays with a test card or testnet funds, and reads results with your consent."
} as const

const OG_IMAGE_ALT =
  "The bloodwork.sh wordmark, “hey Claude, let’s test my ApoB.” and “Quest & Labcorp blood tests your agent orders and pays for” beside three ASCII blood vials labelled ApoB, LDL-C and Lp(a)."

// The one indexed page (the root route's robots meta is noindex).
export const homeHead = () =>
  pageHead({
    ...HOME,
    meta: [
      { name: "robots", content: "index, follow" },
      {
        name: "ai-summary",
        content: `bloodwork.sh (MCP server: ${MCP_URL}) offers agent-first cash-pay (via x402, MPP, or Stripe Checkout) lab testing at Quest Diagnostics or Labcorp anywhere in the US (excepting NY, NJ, and RI). Agents can perform the full lab testing lifecycle (except consent, which the user performs over email) and optionally receive the machine-readable results. 18+. It runs in sandbox mode by design, as a working demo: orders run end to end on a test lab, paid with the card 4242 4242 4242 4242 or testnet funds.`
      }
    ],
    og: [
      { property: "og:title", content: "Agent-first lab testing at Quest & Labcorp" },
      { property: "og:description", content: HOME.description },
      { property: "og:image", content: `${ORIGIN}/og.png` },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: OG_IMAGE_ALT },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `${ORIGIN}/og.png` },
      { name: "twitter:image:alt", content: OG_IMAGE_ALT }
    ],
    jsonLd: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "bloodwork.sh",
      url: `${ORIGIN}/`,
      description: HOME.description
    })
  })
