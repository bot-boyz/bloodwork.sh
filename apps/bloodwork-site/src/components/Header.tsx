import { SECTIONS } from "../content"

const NAV = [
  { label: "how it works", href: `#${SECTIONS.howItWorks}` },
  { label: "faq", href: `#${SECTIONS.faq}` }
] as const

// The wordmark and the nav: on a phone the section links step aside and the wordmark and prices link remain. A test
// page (src/labTests/) passes `home="/"`, so the nav's links reach the homepage's sections.
export const Header = ({ home = "" }: { home?: string }) => (
  <header className="border-vein border-b">
    <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-8">
      <a href="/" aria-label="bloodwork.sh home" className="shrink-0">
        <img src="/brand/wordmark.svg" alt="" width={198} height={24} className="block h-5 w-auto sm:h-6" />
      </a>
      <nav aria-label="Main" className="flex items-center gap-6 font-mono text-ash text-sm">
        {NAV.map((item) => (
          <a
            key={item.label}
            href={`${home}${item.href}`}
            className="hidden no-underline transition-colors hover:text-bone md:inline"
          >
            {item.label}
          </a>
        ))}
        <a href="/pricing" className="no-underline transition-colors hover:text-bone">
          prices
        </a>
      </nav>
    </div>
  </header>
)
