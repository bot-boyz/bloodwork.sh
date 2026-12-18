import type { AgentId } from "../content"
import { cn } from "../lib/utils"

// An agent's logo in the text colour: the SVG is a mask over `currentColor`, so it sits in the palette (bone, or ash
// on a dimmed reel row) whatever colours the file has. Each logo's mask is declared once in globals.css, by
// `data-logo`, so the page's many copies (reel rows, tabs) don't each carry the SVG.
export const AgentLogo = ({ agent, className }: { agent: AgentId; className?: string }) => (
  <span
    aria-hidden="true"
    data-logo={agent}
    className={cn(
      "inline-block shrink-0 bg-current [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]",
      className
    )}
  />
)
