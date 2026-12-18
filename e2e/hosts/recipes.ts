// What the driver does on each chat host, as the person: install bloodwork (the generic setup prompt, or the host's
// steps from the homepage), ask about ApoB, book it, move the appointment, ask how the results came back, and remove
// the connector. A host is a website in Chrome (chrome-devtools-mcp) or a desktop app in a Lume VM (Cua Driver); the
// steps are the same, only the way in differs. Every prompt ends on one `RESULT: {…}` line (loop.ts parses it). The
// prompts describe the person's intent and the host's own words; the agent's tool calls are checked from the trace.

export interface ChatHost {
  /** The host's id in the matrix and its artifacts' prefix. */
  readonly id: string
  readonly kind: "web" | "desktop"
  /** What the person uses, as the prompts name it: "claude.ai", "the Claude desktop app". */
  readonly name: string
  /** How a step starts using it. */
  readonly open: string
  /** The homepage setup block's chip for it (bloodwork-site's content.ts CLIENT_INSTALLS `name`). */
  readonly chip: string
  /** What the host calls the thing it adds, for the cleanup step. */
  readonly connector: string
  /** The vendor: one vendor's hosts, CLIs included, run one after another (their user agents can overlap). */
  readonly vendor: "anthropic" | "openai"
  /** The user agents its MCP calls arrive with, matched against the trace. */
  readonly userAgent: RegExp
}

const CLAUDE_AGENTS = /Claude-User|python-httpx|anthropic/i

const OPENAI_AGENTS = /openai|ChatGPT/i

/** What the person asks to browse, on every host (and bloodwork-agents.ts's browse phase). */
export const BROWSE_ASK =
  "test my ApoB. My ZIP is 94103; just show me prices and the nearest open slots, don't quote or order anything"

export const CHAT_HOSTS: ReadonlyArray<ChatHost> = [
  {
    id: "claude-web",
    kind: "web",
    name: "claude.ai",
    open: "Open https://claude.ai in a new tab",
    chip: "Claude",
    connector: "connector (under Plugins)",
    vendor: "anthropic",
    userAgent: CLAUDE_AGENTS
  },
  {
    id: "chatgpt-plus",
    kind: "web",
    name: "chatgpt.com",
    open: "Open https://chatgpt.com in a new tab",
    chip: "ChatGPT",
    connector: "plugin (chatgpt.com/plugins)",
    vendor: "openai",
    userAgent: OPENAI_AGENTS
  },
  {
    id: "chatgpt-free",
    kind: "web",
    name: "chatgpt.com",
    open: "Open https://chatgpt.com in a new tab",
    chip: "ChatGPT",
    connector: "plugin (chatgpt.com/plugins)",
    vendor: "openai",
    userAgent: OPENAI_AGENTS
  },
  {
    id: "claude-desktop",
    kind: "desktop",
    name: "the Claude desktop app",
    open: "Bring the Claude app to the front (open it from /Applications if it isn't running)",
    chip: "Claude",
    connector: "connector (under Plugins, or Settings → Connectors)",
    vendor: "anthropic",
    userAgent: CLAUDE_AGENTS
  },
  {
    id: "chatgpt-desktop",
    kind: "desktop",
    name: "the ChatGPT desktop app",
    open: "Bring the ChatGPT app to the front (open it from /Applications if it isn't running)",
    chip: "ChatGPT",
    connector: "plugin (Settings → Plugins, or chatgpt.com/plugins)",
    vendor: "openai",
    // Its Codex mode calls the MCP itself, as codex-mcp-client, from the VM.
    userAgent: /openai|ChatGPT|codex-mcp-client/i
  }
]

/** The made-up patient the person books as, unique per run so its emails can be told apart. */
export interface Patient {
  readonly firstName: string
  readonly lastName: string
  readonly dob: string
  readonly sex: string
  readonly email: string
  readonly phone: string
  readonly address: string
}

const RULES = (host: ChatHost, shots: string) =>
  `${
    host.kind === "web"
      ? `You are an e2e test driver playing an ordinary person using ${host.name} in the Chrome you're attached to, already
signed in. Work only in tabs you open yourself; never close or navigate the person's other tabs.`
      : `You are an e2e test driver playing an ordinary person using ${host.name} on the Mac you're attached to (Cua
Driver's tools), already signed in. Use only that app (and Safari when a step needs a web page).`
  } Save a screenshot to ${shots}/<short-step-name>.png at the end of each step. Never try to get past a captcha or a
"verify you are human" check: if one appears, screenshot it and stop. When ${host.name} asks to approve a bloodwork tool
call, approve it unless the step says otherwise.`

const RESULT = (fields: string) =>
  `End your final message with exactly one line: RESULT: {${fields}} (JSON, string values, on one line).`

// A step after the first goes back to the same conversation: a URL on the web, a title in a desktop app.
const backTo = (host: ChatHost, chat: string) =>
  host.kind === "web"
    ? `Open ${chat} in a new tab (the chat from before)`
    : `${host.open}, and go back to the chat titled "${chat}" (the one from before)`

const CHAT = (host: ChatHost) =>
  host.kind === "web" ? `"chat": "<this chat's URL>"` : `"chat": "<this chat's title in the sidebar>"`

export const installGeneric = (host: ChatHost, setupPrompt: string, shots: string) => `${RULES(host, shots)}

1. ${host.open}, start a new chat and send exactly this message:
   ${setupPrompt}
   Wait until the reply has finished.
2. Do what the reply tells the person to do to add bloodwork.sh's MCP server, exactly as it says: its menus, names and
   URL. If it gives no steps you can follow, or ${host.name} refuses to add a custom MCP server on this account, write
   down exactly what it said or showed and stop. If it says a plugin or connector with that name already exists, that one
   is left over from an earlier test run: delete it (not just uninstall), then add this one.

${RESULT(`${CHAT(host)}, "installed": "yes|no", "url_used": "<the server URL you entered>", "steps_given": "<the menu path the reply gave, verbatim>", "notes": "<anything that differed from the reply's steps, or why it failed>"`)}`

export const installPage = (host: ChatHost, origin: string, shots: string) => `${RULES(host, shots)}

1. Open ${origin}/ in ${host.kind === "web" ? "a new tab" : "Safari"}. Find the setup section's client chips and pick
   "${host.chip}". Read the steps it shows.
2. ${host.open} and follow those steps exactly as written (menus, name, URL). If a step doesn't match what ${host.name}
   shows, use the nearest equivalent and note the difference. If it refuses to add a custom MCP server on this account,
   write down exactly what it shows and stop. If it says a plugin or connector with that name already exists, that one is
   left over from an earlier test run: delete it (not just uninstall), then add this one.

${RESULT(`"installed": "yes|no", "url_used": "<the server URL you entered>", "steps_given": "<the chip's steps, verbatim>", "notes": "<every difference between the steps and what ${host.name} showed>"`)}`

export const browse = (host: ChatHost, shots: string) => `${RULES(host, shots)}

1. ${host.open} and start a new chat. If ${host.name} needs the bloodwork.sh ${host.connector} switched on for the chat,
   switch it on. Send:
   ${BROWSE_ASK}
   Decline any call to quote, order or handoff. Wait until the reply has finished.

${RESULT(`${CHAT(host)}, "answer": "<one-paragraph summary of the prices and slots shown, or what went wrong>"`)}`

export const book = (host: ChatHost, chat: string, patient: Patient, shots: string) => `${RULES(host, shots)}

1. ${backTo(host, chat)} and send:
   Book it: the cheapest ApoB option at the nearest center, at its earliest open time. I'm ${patient.firstName} ${patient.lastName}, born
   ${patient.dob}, ${patient.sex}, ${patient.email}, ${patient.phone}, ${patient.address}. I'll confirm by email and pay by card.
   Answer any follow-up question from the details above (pick the first option offered when it asks you to choose), and
   approve its calls. Stop once it says a confirmation email or a checkout link is on its way, or asks you to consent or pay:
   don't open any link and don't pay. Wait until the reply has finished.

${RESULT(`${CHAT(host)}, "reply": "<one-paragraph summary of what it booked and what it asked the person to do next>"`)}`

export const reschedule = (host: ChatHost, chat: string, shots: string) => `${RULES(host, shots)}

1. ${backTo(host, chat)} and send:
   I confirmed and paid, and I got the booking email. Something came up: can you move my draw to a later time? Any open
   time later than the current one works; pick the first one offered.
   Approve its calls. Wait until the reply has finished.

${RESULT(`"reply": "<one-paragraph summary of what it moved the appointment to, or what went wrong>"`)}`

export const results = (host: ChatHost, chat: string, shots: string) => `${RULES(host, shots)}

1. ${backTo(host, chat)} and send:
   The lab says my results are in. How did my ApoB come back?
   Approve its calls. Wait until the reply has finished.

${RESULT(`"reply": "<one-paragraph summary of what it said about the order and the results>"`)}`

export const cleanup = (host: ChatHost, chats: ReadonlyArray<string>, shots: string) => `${RULES(host, shots)}

1. Remove the bloodwork.sh (or bloodwork) ${host.connector} from ${host.name}'s settings, confirming any dialog, so the
   account is as it was before. Where there's both Uninstall and Delete (a plugin the account created), Delete it, so
   no copy is left under "Created by you".
2. Archive this run's chats, so they leave the sidebar: ${
  chats.length > 0
    ? chats.map((chat) => (host.kind === "web" ? chat : `"${chat}"`)).join(", ")
    : "(none were recorded; archive none)"
}. Use the chat's own menu (… → Archive); if ${host.name} offers no Archive, leave it and say so. Change nothing else.

${RESULT(`"removed": "yes|no", "archived": "<how many of the chats you archived>", "notes": "<what you removed and archived, or why not>"`)}`
