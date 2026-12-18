import { MCP_URL, SETUP_PROMPT } from "../../../bloodwork-site/src/content.ts"
import { C } from "../brand"
import { CUES } from "../timeline"
import { Agent, Chat, Tool, User } from "../ui/Chat"
import { Chips } from "../ui/Chips"
import { SetupPrompt } from "../ui/SetupPrompt"
import { Step } from "../ui/Step"

// The tools an agent sees on bloodwork.sh's MCP server (apps/bloodwork's mcp.ts), in the order the flow uses them.
const TOOLS = [
  "search_tests",
  "find_slots",
  "quote",
  "handoff",
  "order",
  "get_order",
  "reschedule",
  "cancel_order",
  "get_results",
  "submit_feedback"
]

export const Connect = () => (
  <Step
    number="01"
    title="Connect your agent"
    body="One pasted line. The agent reads llms.txt and adds the MCP server. A server card and an MCP Registry entry list it too."
    sample={false}
  >
    <div style={{ display: "flex", flexDirection: "column", gap: 56 }}>
      <SetupPrompt size={24} click={{ start: 0.5, at: CUES.copy.at }} />
      <Chat>
        <User at={2.3}>{SETUP_PROMPT}</User>
        <Tool at={3.1} server="web" name="fetch" args="https://bloodwork.sh/llms.txt" />
        <Agent at={4.2}>
          Connected to <span style={{ color: C.ash }}>{MCP_URL}</span>. No sign-in needed.
        </Agent>
        <Agent at={4.8}>
          <Chips items={TOOLS} />
        </Agent>
      </Chat>
    </div>
  </Step>
)
