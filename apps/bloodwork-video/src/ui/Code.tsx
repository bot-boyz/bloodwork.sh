import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { C, MONO, SANS } from "../brand"
import excerpts from "../excerpts.gen.json"
import { Frame } from "./Frame"
import { Centred } from "./keepOut"
import { progress, rise } from "./motion"

export type ExcerptId = keyof typeof excerpts

/** A callout: source lines `[from, to]` in block `block`, lit from `at` seconds, with its note on the left. */
export type Callout = { block: number; lines: readonly [number, number]; at: number; note: string }

const KEYWORDS = new Set(
  "const let return if else export async await yield function new import from type case switch default throw for of in typeof as".split(
    " "
  )
)

// One line's tokens, coloured with the palette alone: keywords arterial, strings and numbers plasma, comments ash.
const TOKEN =
  /(\/\/.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d[\d_x.a-f]*\b)|([A-Za-z_$][\w$]*)/g

const colourOf = (match: RegExpExecArray) => {
  if (match[1]) return C.ash

  if (match[2] || match[3]) return C.plasma

  if (match[4] && KEYWORDS.has(match[4])) return C.arterial

  return undefined
}

/** A block comment's lines (its opener, ` * …` and its closer) are comment throughout. */
const isBlockCommentLine = (text: string) => /^\s*(\/\*|\*)/.test(text)

const Highlighted = ({ text }: { text: string }) => {
  if (isBlockCommentLine(text)) return <span style={{ color: C.ash }}>{text}</span>

  const parts: Array<{ key: number; text: string; color: string | undefined }> = []
  let last = 0

  for (const match of text.matchAll(TOKEN)) {
    if (match.index > last) parts.push({ key: last, text: text.slice(last, match.index), color: undefined })
    parts.push({ key: match.index, text: match[0], color: colourOf(match) })
    last = match.index + match[0].length
  }

  if (last < text.length) parts.push({ key: last, text: text.slice(last), color: undefined })

  return (
    <>
      {parts.map((part) => (
        <span key={part.key} style={part.color ? { color: part.color } : undefined}>
          {part.text}
        </span>
      ))}
    </>
  )
}

type Block = (typeof excerpts)[ExcerptId][number]

/** One excerpt in its frame, titled with its file and lines; a callout on block `index` lights its lines. */
export const Excerpt = ({
  block,
  index,
  callouts,
  size,
  at,
  dim
}: {
  block: Block
  index: number
  callouts: readonly Callout[]
  size: number
  at: number
  dim: number
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const lineHeight = Math.round(size * 1.5)

  return (
    <Frame title={block.label} surface={C.crypt} style={{ padding: "26px 0 16px", ...rise(frame, fps, at) }}>
      {block.lines.map((line) => {
        const n = line.n

        if (n === null) {
          return (
            <div
              key={line.key}
              style={{
                paddingLeft: 24,
                fontFamily: MONO,
                fontSize: size,
                color: C.ash,
                lineHeight: `${lineHeight}px`
              }}
            >
              ⋮
            </div>
          )
        }

        const which = callouts.findIndex(
          (callout) => callout.block === index && n >= callout.lines[0] && n <= callout.lines[1]
        )

        const callout = callouts[which]
        const lit = callout ? progress(frame, fps, callout.at, 0.3) : 0
        const first = callout?.lines[0] === n

        return (
          <div
            key={line.key}
            style={{
              display: "flex",
              fontFamily: MONO,
              fontSize: size,
              lineHeight: `${lineHeight}px`,
              whiteSpace: "pre",
              background: lit > 0 ? `rgba(118, 7, 20, ${0.55 * lit})` : undefined,
              position: "relative",
              opacity: lit > 0 ? dim + (1 - dim) * lit : dim
            }}
          >
            <span
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: 3,
                background: C.arterial,
                opacity: lit
              }}
            />
            <span style={{ width: 64, flex: "none", textAlign: "right", paddingRight: 18, color: C.ash }}>{n}</span>
            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", paddingRight: 56 }}>
              <Highlighted text={line.text} />
            </span>
            <span
              style={{
                position: "absolute",
                right: 18,
                fontSize: size,
                color: C.arterial,
                opacity: first ? lit : 0
              }}
            >
              {which + 1}
            </span>
          </div>
        )
      })}
    </Frame>
  )
}

// A cut-away to the code: the beat's title and numbered notes on the left, the repo's own excerpts (src/excerpts.gen.json,
// real lines and line numbers) on the right, each callout's lines lit and numbered as its note comes in.
export const CodeScene = ({
  kicker,
  title,
  excerpt,
  callouts,
  size = 17
}: {
  kicker: string
  title: string
  excerpt: ExcerptId
  callouts: readonly Callout[]
  size?: number
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const blocks = excerpts[excerpt]
  const firstAt = Math.min(...callouts.map((callout) => callout.at))
  const dim = 1 - 0.45 * progress(frame, fps, firstAt, 0.4)

  return (
    <AbsoluteFill style={{ background: C.void, fontFamily: SANS, color: C.bone }}>
      <Centred style={{ left: 120, width: 440 }}>
        <div>
          <p style={{ margin: 0, fontFamily: MONO, fontSize: 22, color: C.arterial, ...rise(frame, fps, 0.1) }}>
            {kicker}
          </p>
          <h2
            style={{
              margin: "16px 0 0",
              fontWeight: 500,
              fontSize: 48,
              lineHeight: 1.12,
              letterSpacing: "-0.01em",
              ...rise(frame, fps, 0.1)
            }}
          >
            {title}
          </h2>
          <ol style={{ margin: "34px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 18 }}>
            {callouts.map((callout, i) => (
              <li key={callout.note} style={{ display: "flex", gap: 14, ...rise(frame, fps, callout.at) }}>
                <span style={{ fontFamily: MONO, fontSize: 20, color: C.arterial, paddingTop: 3 }}>{i + 1}</span>
                <span style={{ fontSize: 24, lineHeight: 1.35 }}>{callout.note}</span>
              </li>
            ))}
          </ol>
        </div>
      </Centred>
      <div
        style={{
          position: "absolute",
          left: 620,
          right: 80,
          top: 60,
          bottom: 60,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 40
        }}
      >
        {blocks.map((block, b) => (
          <Excerpt
            key={block.label}
            block={block}
            index={b}
            callouts={callouts}
            size={size}
            at={0.3 + b * 0.25}
            dim={dim}
          />
        ))}
      </div>
    </AbsoluteFill>
  )
}
