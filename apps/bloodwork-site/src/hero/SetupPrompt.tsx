import { useEffect, useRef } from "react"
import { track } from "../analytics"
import { AGENTS, SETUP_PROMPT } from "../content"
import { cn } from "../lib/utils"
import { Graph, GraphBody } from "../mdxcn/ui/graph-frame"
import { AgentLogo } from "./AgentLogo"
import { ClientInstalls } from "./ClientInstalls"
import { holdReels, releaseReels } from "./autoplay"
import { primeSweep, sweep } from "./sweep"
import { useCopy } from "./useCopy"

/**
 * The setup prompt (one fixed string) with its copy button, captioned "Give this to your agent" (the hero's with the
 * agents' logos, the first five on a phone, where the caption has room for no more).
 *
 * The element's text is exactly the prompt, laid out as written. The widget is as wide as the prompt and its button
 * side by side; narrower than that, the prompt scrolls sideways inside the frame while the button stays put (never
 * wrapping, so its height holds; never the page). The prompt's scroller pulls 0.5rem into the gap (its -m-2, room for
 * the prompt's hover border), so gap-4 shows as 0.5rem between the prompt and its button.
 *
 * The whole prompt is a button that copies it too, and every copy sends a soft sweep across the frame (sweep.ts).
 * Pointing at it or focusing in it holds the reels and readies the wave. `compact` is How it works' version: smaller
 * type and a smaller button, without the client chips (ClientInstalls.tsx) the others have below. `where` names the
 * copy in its `prompt_copied` event (`article`: a guide's `{setup}` block, guides/prose.ts).
 */
export const SetupPrompt = ({
  where,
  id,
  className,
  compact
}: {
  where: "hero" | "how_it_works" | "cta" | "tool" | "article"
  id?: string
  className?: string
  compact?: boolean
}) => {
  const { copied, copy } = useCopy()
  const box = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)

  const copyPrompt = () => {
    copy(SETUP_PROMPT)
    track("prompt_copied", { where })

    if (body.current && content.current) void sweep(body.current, content.current)
  }

  useEffect(() => {
    const element = box.current

    if (!element) return

    const near = () => {
      holdReels()

      if (body.current && content.current) void primeSweep(body.current, content.current)
    }

    const events = [
      ["pointerenter", near],
      ["pointerleave", releaseReels],
      ["focusin", near],
      ["focusout", releaseReels]
    ] as const

    for (const [name, listener] of events) element.addEventListener(name, listener)

    return () => {
      for (const [name, listener] of events) element.removeEventListener(name, listener)
    }
  }, [])

  return (
    <div
      ref={box}
      id={id}
      className={cn("w-fit min-w-0 max-w-full scroll-mt-24 [--graph-surface:var(--crypt)]", className)}
    >
      <Graph title={<Caption logos={where === "hero"} />} className="bg-crypt">
        <GraphBody ref={body} className={cn("relative", compact ? "px-3 pt-5 pb-3" : "px-4 pt-6 pb-5 sm:px-6")}>
          <div ref={content} className="flex items-center gap-4">
            <div className="-m-2 min-w-0 flex-1 overflow-x-auto p-2">
              <button
                type="button"
                data-prompt
                onClick={copyPrompt}
                className={cn(
                  "block w-max min-w-full cursor-copy whitespace-pre rounded-sm border border-transparent bg-transparent p-2 text-left font-mono text-bone transition-colors hover:border-vein",
                  compact ? "text-[11px] leading-[1.6]" : "text-[13px] leading-[1.7]"
                )}
              >
                {SETUP_PROMPT}
              </button>
            </div>
            <button
              type="button"
              data-copy-prompt
              onClick={copyPrompt}
              className={cn(
                "shrink-0 cursor-pointer rounded-sm border-0 bg-arterial font-medium font-mono text-void transition-colors hover:bg-bone",
                compact ? "h-7 min-w-24 px-3 text-xs" : "h-9 min-w-32 px-4 text-sm"
              )}
            >
              {copied ? "Copied" : "Copy prompt"}
            </button>
            <span role="status" className="sr-only">
              {copied ? "Setup prompt copied" : ""}
            </span>
          </div>
        </GraphBody>
      </Graph>
      {!compact && <ClientInstalls />}
    </div>
  )
}

const Caption = ({ logos }: { logos: boolean }) => (
  <>
    Give this to your agent
    {logos && (
      <span className="ml-2 inline-flex items-center gap-1 align-[-0.1em] text-ash">
        {AGENTS.map((agent, i) => (
          <AgentLogo key={agent.id} agent={agent.id} className={cn("size-3", i >= 5 && "hidden sm:inline-block")} />
        ))}
      </span>
    )}
  </>
)
