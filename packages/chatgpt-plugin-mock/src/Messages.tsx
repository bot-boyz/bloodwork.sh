// The JSON-RPC traffic between the host and the widget (DialKit has no log view): a floating list that minimizes to a
// pill, with the MCP connection's state. Click a message to see it whole.
import { useEffect, useState } from "react"
import type { Logged } from "./App.tsx"

type Props = {
  readonly log: ReadonlyArray<Logged>
  readonly clearLog: () => void
  readonly mcpError: string | undefined
}

const summary = (message: unknown) => {
  const rpc = message as { id?: unknown; method?: string; openai?: string; error?: unknown }

  if (rpc.openai) return `window.openai.${rpc.openai}`

  if (rpc.method) return `${rpc.method}${rpc.id === undefined ? "" : ` #${rpc.id}`}`

  return `${rpc.error ? "error" : "result"} #${String(rpc.id)}`
}

export const Messages = ({ log, clearLog, mcpError }: Props) => {
  const [minimized, setMinimized] = useState(() => {
    try {
      return localStorage.getItem("chatgpt-plugin-mock:messages-minimized") === "true"
    } catch {
      return false
    }
  })

  const [open, setOpen] = useState<number>()

  useEffect(() => {
    try {
      localStorage.setItem("chatgpt-plugin-mock:messages-minimized", String(minimized))
    } catch {}
  }, [minimized])

  const dot = <span className={`dot ${mcpError ? "bad" : "good"}`} title={mcpError ?? "MCP connected"} />

  if (minimized)
    return (
      <button type="button" className="messages-pill" onClick={() => setMinimized(false)}>
        {dot} {log.length} messages
      </button>
    )

  return (
    <aside className="messages-panel">
      <header>
        {dot}
        <b>Messages</b>
        <span className="muted">{log.length}</span>
        <span className="spacer" />
        <button type="button" onClick={clearLog}>
          clear
        </button>
        <button type="button" onClick={() => setMinimized(true)} aria-label="Minimize">
          –
        </button>
      </header>
      {mcpError && <p className="error">MCP: {mcpError}</p>}
      <ol>
        {log.map((entry) => (
          <li key={entry.id}>
            <button type="button" onClick={() => setOpen(open === entry.id ? undefined : entry.id)}>
              <span className="muted">{entry.direction === "host→widget" ? "→" : "←"}</span> {summary(entry.message)}
            </button>
            {open === entry.id && <pre>{JSON.stringify(entry.message, null, 2)}</pre>}
          </li>
        ))}
      </ol>
    </aside>
  )
}
