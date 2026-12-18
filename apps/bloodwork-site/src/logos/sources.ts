export type LogoSource = { source: string; licence: string; note?: string }

export const logoSources: Record<string, LogoSource> = {
  claude: {
    source: "https://cdn.jsdelivr.net/npm/simple-icons@16.36.0/icons/claude.svg",
    licence: "CC0-1.0 (simple-icons); Claude is a trademark of Anthropic"
  },
  "claude-code": {
    source: "https://cdn.jsdelivr.net/npm/simple-icons@16.36.0/icons/claudecode.svg",
    licence: "CC0-1.0 (simple-icons); Claude Code is a trademark of Anthropic",
    note: "Claude Code's own pixel mark (simple-icons' claudecode), not the Claude starburst"
  },
  gemini: {
    source: "https://cdn.jsdelivr.net/npm/simple-icons@16.36.0/icons/googlegemini.svg",
    licence: "CC0-1.0 (simple-icons); Gemini is a trademark of Google"
  },
  chatgpt: {
    source: "https://chatgpt.com/cdn/assets/favicon.6a33781f61.svg",
    licence: "© OpenAI, trademark; use under OpenAI's brand guidelines (https://openai.com/brand)",
    note: "OpenAI Blossom mark from ChatGPT's own favicon (simple-icons dropped OpenAI)"
  },
  codex: {
    source: "https://chatgpt.com/cdn/assets/favicon-c80e01a96037.svg",
    licence: "© OpenAI, trademark; use under OpenAI's brand guidelines (https://openai.com/brand)",
    note: "chatgpt.com/codex serves the same OpenAI Blossom; no first-party vector of Codex's app icon exists"
  },
  grok: {
    source: "https://grok.com/images/favicon.svg",
    licence: "© xAI, trademark; use under xAI's brand guidelines (https://x.ai/legal/brand-guidelines)",
    note: "The mark's two paths from grok.com's favicon, without its dark tile"
  },
  muse: {
    source: "https://muse.ai/images/landing/brand/muse-logo.svg",
    licence: "© Meta, trademark",
    note: "Meta's Muse agent; the looping M by Jessica Hische, its blue gradient flattened to one colour"
  },
  instinct: {
    source: "https://instinct.com/redesign/stickman.png",
    licence: "© Instinct (Spear Street Technology, Inc.), trademark",
    note: "Traced with potrace from the site's 135×355 raster stickman (no vector published; instinct.com/redesign/wordmark.svg is the wordmark only), then `svgo --multipass -p 0`"
  }
}
