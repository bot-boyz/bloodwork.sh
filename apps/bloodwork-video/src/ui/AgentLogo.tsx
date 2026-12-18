import type { AgentId } from "../../../bloodwork-site/src/content.ts"
import chatgpt from "../../../bloodwork-site/src/logos/chatgpt.svg"
import claudeCode from "../../../bloodwork-site/src/logos/claude-code.svg"
import claude from "../../../bloodwork-site/src/logos/claude.svg"
import codex from "../../../bloodwork-site/src/logos/codex.svg"
import gemini from "../../../bloodwork-site/src/logos/gemini.svg"
import grok from "../../../bloodwork-site/src/logos/grok.svg"
import instinct from "../../../bloodwork-site/src/logos/instinct.svg"
import muse from "../../../bloodwork-site/src/logos/muse.svg"

const LOGOS: Record<AgentId, string> = {
  claude,
  chatgpt,
  grok,
  muse,
  instinct,
  gemini,
  codex,
  "claude-code": claudeCode
}

// An agent's logo in the text colour, as the site draws it (bloodwork-site's hero/AgentLogo.tsx): the SVG masks
// `currentColor`.
export const AgentLogo = ({ agent }: { agent: AgentId }) => (
  <span
    style={{
      display: "inline-block",
      flexShrink: 0,
      width: "0.72em",
      height: "0.72em",
      marginRight: "0.22em",
      alignSelf: "center",
      background: "currentColor",
      maskImage: `url("${LOGOS[agent]}")`,
      maskSize: "contain",
      maskRepeat: "no-repeat",
      maskPosition: "center"
    }}
  />
)
