import type { ReactNode } from "react"
import { useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import { Frame } from "./Frame"
import { progress, rise } from "./motion"

// An agent conversation: the person's messages, the agent's replies and its calls to bloodwork.sh's MCP tools, by
// their real names and arguments (apps/bloodwork's mcp.ts). Every item keeps its place from the first frame and fades
// in at `at` seconds, so nothing jumps as the conversation fills.

export const Chat = ({ children }: { children: ReactNode }) => (
  <Frame title="your agent" style={{ padding: "48px 44px 40px" }}>
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>{children}</div>
  </Frame>
)

export const User = ({ at, children }: { at: number; children: ReactNode }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return (
    <div
      style={{
        alignSelf: "flex-end",
        maxWidth: "80%",
        padding: "14px 22px",
        background: C.crypt,
        border: `1px solid ${C.vein}`,
        borderRadius: 6,
        fontFamily: SANS,
        fontSize: 28,
        lineHeight: 1.4,
        ...rise(frame, fps, at)
      }}
    >
      {children}
    </div>
  )
}

export const Agent = ({ at, children }: { at: number; children: ReactNode }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  return <div style={{ fontFamily: SANS, fontSize: 28, lineHeight: 1.45, ...rise(frame, fps, at) }}>{children}</div>
}

/** A tool call: its server, name and arguments at `at`, its answer (children) a moment later. */
export const Tool = ({
  at,
  server = "bloodwork.sh",
  name,
  args,
  children
}: {
  at: number
  server?: string
  name: string
  args: string
  children?: ReactNode
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const answered = at + 0.9
  const pending = frame < answered * fps

  return (
    <div style={{ fontFamily: MONO, fontSize: 21, lineHeight: 1.5, ...rise(frame, fps, at) }}>
      <div style={{ display: "flex", gap: 12, alignItems: "baseline" }}>
        <span style={{ color: pending && Math.floor(frame / 8) % 2 === 0 ? C.vein : C.arterial }}>●</span>
        <span style={{ color: C.ash }}>{server}</span>
        <span style={{ color: C.bone, fontWeight: 500 }}>{name}</span>
        <span style={{ color: C.ash, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{args}</span>
      </div>
      {children ? (
        <div
          style={{
            marginTop: 10,
            marginLeft: 8,
            paddingLeft: 22,
            borderLeft: `1px solid ${C.vein}`,
            color: C.bone,
            opacity: progress(frame, fps, answered, 0.35)
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}

/** A key: value line of a tool's answer. */
export const Field = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <span style={{ color: C.ash }}>{name}: </span>
    {children}
  </div>
)
