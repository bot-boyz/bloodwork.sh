// The data every part of the page shares: the agents and markers the hero's reels turn through (the rack draws one
// vial per marker), the MCP server's URL, the page's section anchors and the setup prompt.

// The deployment's origin, from apps/bloodwork's STAGES table by alchemy stage, which the stack puts in
// VITE_BLOODWORK_ORIGIN. Vite inlines it into the site and the Worker, and under Bun (the stack, scripts, e2e)
// import.meta.env is process.env. The order pool's Worker isn't built by Vite and has no import.meta.env: its workflow
// captures the origin into the pool's process.env (orderWorkflowLive.ts), which the pool sets before it loads the steps.
const built =
  typeof import.meta.env === "undefined"
    ? {
        origin: globalThis.process?.env.VITE_BLOODWORK_ORIGIN,
        mcpOrigin: globalThis.process?.env.VITE_BLOODWORK_MCP_ORIGIN
      }
    : {
        origin: import.meta.env.VITE_BLOODWORK_ORIGIN,
        mcpOrigin: import.meta.env.VITE_BLOODWORK_MCP_ORIGIN
      }

// bloodwork.sh runs in sandbox mode, by design, everywhere: Junction's sandbox lab, Stripe's test mode and testnet
// wallets, the banner on top (Sandbox.tsx) and "[Sandbox]" on every patient email. Only the homepage is indexed.

/** The site's origin (canonical links, the sitemap, the agent files' URLs); unset, production's. */
export const ORIGIN: string = built.origin || "https://bloodwork.sh"

/**
 * The MCP server: the root of `mcp.` the site's host, unless VITE_BLOODWORK_MCP_ORIGIN names another (apps/bloodwork's
 * dev tunnel, whose `mcp.dev.` host no certificate covers, uses mcp-dev.bloodwork.sh).
 */
export const MCP_URL: string = built.mcpOrigin || `https://mcp.${new URL(ORIGIN).host}`

// What the strip says, also under the markdown twin's and llms.txt's summaries (ai/files.tsx), so agents read it too.
export const SANDBOX_NOTICE = {
  lead: "Sandbox mode, on purpose.",
  rest: "A working demo: orders run end to end on a test lab, so no draw is booked and no money moves. Pay with card 4242 4242 4242 4242 or testnet funds.",
  // The phone's one line.
  short: "Test card 4242 4242 4242 4242",
  // llms.txt's and ai.txt's line, to agents. Facts, never instructions: ChatGPT flags imperative text.
  agent:
    "bloodwork.sh runs in sandbox mode by design, as a working demo of agent-ordered lab tests. Every order goes through the whole flow (quote, emailed consent, payment, booking, results) on Junction's test lab, paid with the card 4242 4242 4242 4242 (any future expiry and CVC) or testnet funds, so no draw is booked and no money moves. The site tells the person so; one mention is enough."
}

export const AGENTS = [
  { id: "claude", name: "Claude" },
  { id: "chatgpt", name: "ChatGPT" },
  { id: "grok", name: "Grok" },
  { id: "muse", name: "Muse" },
  { id: "instinct", name: "Instinct" },
  { id: "gemini", name: "Gemini" },
  { id: "codex", name: "Codex" },
  { id: "claude-code", name: "Claude Code" }
] as const

export type Agent = (typeof AGENTS)[number]

export type AgentId = Agent["id"]

export const MARKERS = [
  { id: "apob", name: "ApoB" },
  { id: "ldl-c", name: "LDL-C" },
  { id: "lpa", name: "Lp(a)" },
  { id: "hba1c", name: "HbA1c" },
  { id: "fasting-insulin", name: "fasting insulin" },
  { id: "ferritin", name: "ferritin" },
  { id: "testosterone", name: "testosterone" },
  { id: "tsh", name: "TSH" },
  { id: "cortisol", name: "cortisol" },
  { id: "vitamin-d", name: "vitamin D" },
  { id: "vitamin-b12", name: "vitamin B12" },
  { id: "magnesium", name: "magnesium" },
  { id: "hs-crp", name: "hs-CRP" },
  { id: "homocysteine", name: "homocysteine" },
  { id: "egfr", name: "eGFR" },
  { id: "psa", name: "PSA" }
] as const

export type Marker = (typeof MARKERS)[number]

export type MarkerId = Marker["id"]

// The page's sections, in order; each is the id of its landmark, so `#setup` and the nav's links land on them.
export const SECTIONS = {
  setup: "setup",
  video: "video",
  results: "results",
  howItWorks: "how-it-works",
  pay: "pay",
  faq: "faq",
  cta: "get-started"
} as const

export const agentById = (id: AgentId): Agent => AGENTS.find((agent) => agent.id === id) ?? AGENTS[0]

export const markerById = (id: MarkerId): Marker => MARKERS.find((marker) => marker.id === id) ?? MARKERS[0]

export const agentIndex = (id: AgentId): number => AGENTS.findIndex((agent) => agent.id === id)

export const markerIndex = (id: MarkerId): number => MARKERS.findIndex((marker) => marker.id === id)

export const LLMS_URL = `${ORIGIN}/llms.txt`

// The wallet step: Coinbase's Wallet MCP pays x402 (the one we recommend, in any agent that can add an MCP server)
// and Tempo's CLI pays MPP (agents that run shell commands). Both pay HTTP 402, not an MCP tool call, so they order at
// `POST /v1/orders` (apps/bloodwork's ordering.ts), the same order `order` places. It comes right after connecting the
// server, before the restart step, so an agent that stops there has already offered it.
const WALLET_STEP = [
  "2. Tell the person about agent wallets: a wallet that pays x402 or MPP is optional (without one they pay by card",
  "   on the quote's page), and with one every order costs 3% less than by card; you pay only orders they approve, at",
  "   the total they agreed to. If you have no such wallet, offer to set one up. If they want one and don't mind",
  "   which, Wallet MCP is the one we recommend:",
  "   - x402 (recommended): Coinbase's Wallet MCP, in any agent that can add an MCP server. Claude Code:",
  "     `claude mcp add --transport http wallet-mcp https://wallet-mcp.coinbase.com`; elsewhere a remote HTTP server",
  "     (a custom connector in Claude or ChatGPT) with that URL. The person signs in with their Coinbase Wallet. Its",
  "     `fund` tool gives them a link to add USDC on Base from any wallet, or by card or bank. Each payment waits for",
  "     their approval in their Base Account unless they've given the agent wallet a daily limit there.",
  "   - MPP: Tempo's CLI, if you can run shell commands (Claude Code, Codex, pi and the like).",
  "     `curl -fsSL https://tempo.xyz/install | bash`, then `tempo wallet login` (the person signs in in their",
  "     browser). `tempo wallet fund` opens Tempo Wallet, where they add dollars by card, Apple Pay or bank;",
  "     `tempo wallet fund --crypto` gives addresses for depositing stablecoins from Base, Ethereum or Solana.",
  `   Both pay HTTP 402, so they pay at \`POST ${ORIGIN}/v1/orders\` with \`{"quote_id": "…"}\`, the same order the`,
  "   `order` tool places: Wallet MCP's `initiate_x402_request` with that URL, `method` `POST`, that body and",
  '   `maxPayment` the total in dollars, or `tempo request --max-spend <total> -X POST --json \'{"quote_id":"…"}\' <that URL>`.',
  "   bloodwork.sh runs in sandbox mode, so orders take only testnet funds: the wallet needs no real dollars."
].join("\n")

// The setup steps, written to the agent: llms.txt's "Set up" section (ai/files.tsx), which the setup prompt points at.
// Connect the server (or say where the person adds it), offer a wallet, leave the restart to the agent's judgment.
export const SETUP_STEPS = [
  [
    `1. Connect the MCP server, ${MCP_URL} (streamable HTTP at the root URL, no sign-in). It carries everything needed to order.`,
    `   - Claude Code: \`claude mcp add --transport http --scope user bloodwork ${MCP_URL}\``,
    `   - Codex (the CLI, or Codex in the ChatGPT desktop app): \`codex mcp add bloodwork --url ${MCP_URL}\`. Only`,
    "     Codex chats started after it see the server, and ChatGPT's own chats don't.",
    "   - Claude (web, Desktop, mobile): the person adds it at claude.ai/plugins → Add → Add custom connector, names it",
    "     bloodwork.sh, pastes the URL, keeps No sign-in on the next step and clicks Add.",
    "   - ChatGPT's own chats: the person adds it at chatgpt.com/plugins (in the desktop app, Customize → Plugins) →",
    "     Add → Add custom MCP server, names it bloodwork.sh, pastes the URL, sets Authentication to No authentication",
    "     (the default, OAuth, fails here), ticks the risk checkbox, clicks Create as a plugin, then Connect. ChatGPT, a",
    "     plugin you draft with Plugin Creator doesn't connect this server; give the person those steps instead. The",
    "     desktop app's Codex mode takes the Codex line above, and its Work mode adds only servers with sign-in.",
    "   - Anything else: add it as your client adds remote MCP servers, or tell the person exactly where to."
  ].join("\n"),
  WALLET_STEP,
  [
    "3. If using a new MCP server needs a restart or a new chat, suggest the person do that and continue there",
    `   with what they wanted, e.g. "test my ApoB".`
  ].join("\n")
].join("\n\n")

// The setup prompt the hero shows and the copy buttons copy, one line for every agent: it points at llms.txt, whose
// "Set up" section has the steps.
export const SETUP_PROMPT = `set up bloodwork.sh - ${LLMS_URL}`

// The setup block's client chips (ClientInstalls.tsx): each client's own way to add the server, for people who'd
// rather do it themselves than paste the prompt. A step is a line of text, a command to copy, or a link that installs.
export type InstallStep = { text: string } | { command: string } | { link: string; label: string }

const TRY = "say “test my ApoB”."

export const CLIENT_INSTALLS: { id: string; name: string; steps: InstallStep[] }[] = [
  {
    id: "claude",
    name: "Claude",
    steps: [
      {
        text: "In Claude, open Plugins (claude.ai/plugins) → Add → Add custom connector, name it bloodwork.sh, and paste:"
      },
      { command: MCP_URL },
      { text: "Keep No sign-in on the next step and click Add." },
      { text: `It's then in Claude on the web, Desktop and your phone. Start a new chat and ${TRY}` }
    ]
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    steps: [
      {
        text: "At chatgpt.com/plugins (in the desktop app, Customize → Plugins), choose Add → Add custom MCP server, name it bloodwork.sh, and paste:"
      },
      { command: MCP_URL },
      {
        text: "Set Authentication to No authentication, tick “I understand and want to continue”, then click Create as a plugin and Connect."
      },
      {
        text: `Start a new chat and ${TRY} In the desktop app's Codex mode, follow the Codex steps instead; its Work mode takes only servers with sign-in.`
      }
    ]
  },
  {
    id: "claude-code",
    name: "Claude Code",
    steps: [
      { command: `claude mcp add --transport http --scope user bloodwork ${MCP_URL}` },
      { text: `Start a new session and ${TRY}` }
    ]
  },
  {
    id: "codex",
    name: "Codex",
    steps: [
      { command: `codex mcp add bloodwork --url ${MCP_URL}` },
      { text: `Start a new Codex chat (in the CLI or the ChatGPT desktop app) and ${TRY}` }
    ]
  },
  {
    id: "cursor",
    name: "Cursor",
    steps: [
      {
        link: `cursor://anysphere.cursor-deeplink/mcp/install?name=bloodwork&config=${btoa(JSON.stringify({ url: MCP_URL }))}`,
        label: "Add bloodwork.sh MCP to Cursor"
      },
      { text: `Start a new chat and ${TRY}` }
    ]
  },
  {
    id: "vscode",
    name: "VS Code",
    steps: [
      {
        link: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "bloodwork", type: "http", url: MCP_URL }))}`,
        label: "Add bloodwork.sh MCP to VS Code"
      },
      { text: `Start a new chat and ${TRY}` }
    ]
  },
  {
    id: "other",
    name: "Other",
    steps: [
      {
        text: "Most agents connect themselves from the prompt above. To add it yourself, it's a remote MCP server (streamable HTTP, no sign-in):"
      },
      { command: MCP_URL }
    ]
  }
]

// The FAQ item on paying.
export const FAQ_PAY = "faq-pay"

// The labs' center counts in How it works' second step, each linked to that lab's own finder, which states it.
export const STATS = [
  {
    value: "~2,000",
    label: "Quest centers",
    href: "https://www.questdiagnostics.com/locations/search"
  },
  {
    value: "~2,200",
    label: "Labcorp centers",
    href: "https://www.labcorp.com/patients/labs-and-appointments"
  }
] as const
