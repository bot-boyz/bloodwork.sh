import { Band, Lead, Page, Top, Who } from "../guides/GuidePages"
import type { GuideIndexPage as Index } from "../guides/indexes"
import { Setup } from "../labTests/TestPage"
import { WHO } from "../labTests/catalog"
import { TOOL_PAGES_DATA } from "./tools"

// The calculators' index (/tools), prerendered (routes/tools.index.tsx): the answer beside the setup prompt, then a
// card per calculator (its header from public/tools/<slug>.webp, its name, what it does and the tests it orders),
// each in a black-and-white ASCII frame. The frame and the image are decoration, so the twin reads each card as its
// link and text.

const EDGE = "-".repeat(400)

const SIDE = "|\n".repeat(200)

// `+--+` corners and edges, then `|` sides (a line each, so they sit under the corners), in plain ASCII (the Basic font subset), drawn over the card's padding.
const AsciiFrame = ({ children }: { children: React.ReactNode }) => (
  <div className="relative h-full px-[2ch] py-[1.5em] font-mono text-ash text-sm leading-none transition-colors group-hover:text-arterial">
    {(["top-0", "bottom-0"] as const).map((edge) => (
      <span
        key={edge}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 ${edge} flex select-none whitespace-nowrap`}
      >
        <span>+</span>
        <span className="min-w-0 flex-1 overflow-hidden">{EDGE}</span>
        <span>+</span>
      </span>
    ))}
    {(["left-0", "right-0"] as const).map((side) => (
      <span
        key={side}
        aria-hidden="true"
        className={`pointer-events-none absolute top-[1em] bottom-[1em] ${side} select-none overflow-hidden whitespace-pre`}
      >
        {SIDE}
      </span>
    ))}
    {children}
  </div>
)

export const ToolsIndexPage = ({ page }: { page: Index }) => (
  <Page>
    <Top>
      <Lead page={{ ...page, answer: [{ key: "0", kind: "text", text: page.answer }] }} />
      <Setup />
    </Top>
    <Band id="pages" label={page.heading}>
      <ul className="m-0 grid max-w-[72rem] list-none gap-8 p-0 md:grid-cols-2">
        {TOOL_PAGES_DATA.map((tool) => (
          <li key={tool.path} data-tool-card={tool.slug}>
            <a href={tool.path} className="group block h-full no-underline">
              <AsciiFrame>
                <img
                  src={`/tools/${tool.slug}.webp`}
                  alt=""
                  width={1000}
                  height={426}
                  loading="lazy"
                  decoding="async"
                  className="block aspect-[1000/426] h-auto w-full bg-black"
                />
                <span className="mt-5 block font-medium font-sans text-bone text-xl leading-tight">{tool.name}</span>
                <span className="mt-3 line-clamp-3 block font-sans text-ash text-sm leading-normal">
                  {tool.description}
                </span>
                <span className="mt-4 block text-bone text-xs leading-normal">
                  orders: {tool.tests.map((test) => test.entry.name).join(" + ")}
                </span>
              </AsciiFrame>
            </a>
          </li>
        ))}
      </ul>
    </Band>
    <Who answer={WHO} />
  </Page>
)
