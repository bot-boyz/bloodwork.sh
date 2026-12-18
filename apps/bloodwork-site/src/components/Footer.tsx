import { MCP_URL } from "../content"

type Link = { readonly label: string; readonly href: string }

// Every hub and money page, linked from every page by what people search for. The e2e fetches each href.
const COLUMNS: ReadonlyArray<{ readonly heading: string; readonly links: ReadonlyArray<Link> }> = [
  {
    heading: "Blood tests",
    links: [
      { label: "All blood tests", href: "/tests" },
      { label: "Blood test panels", href: "/panels" },
      { label: "Heart health tests", href: "/tests/heart" },
      { label: "Thyroid tests", href: "/tests/thyroid" },
      { label: "Metabolic tests", href: "/tests/metabolic" },
      { label: "Hormone tests", href: "/tests/hormones" },
      { label: "Blood test prices", href: "/pricing" },
      { label: "Quest Diagnostics tests", href: "/labs/quest" },
      { label: "Labcorp tests", href: "/labs/labcorp" }
    ]
  },
  {
    heading: "Popular tests",
    links: [
      { label: "ApoB test", href: "/tests/apob" },
      { label: "Lp(a) test", href: "/tests/lpa" },
      { label: "HbA1c test", href: "/tests/hba1c" },
      { label: "Lipid panel", href: "/panels/lipid-panel" },
      { label: "CMP blood test", href: "/panels/cmp" },
      { label: "CBC blood test", href: "/panels/cbc" },
      { label: "TSH test", href: "/tests/tsh" },
      { label: "Vitamin D test", href: "/tests/vitamin-d" },
      { label: "Ferritin test", href: "/tests/ferritin" },
      { label: "Testosterone test", href: "/tests/testosterone" },
      { label: "PSA test", href: "/tests/psa" },
      { label: "hs-CRP test", href: "/tests/hs-crp" }
    ]
  },
  {
    heading: "Guides",
    links: [
      { label: "Order a blood test with Claude", href: "/guides/order-blood-test-with-claude" },
      { label: "Order a blood test with ChatGPT", href: "/guides/order-blood-test-with-chatgpt" },
      { label: "Blood test without a doctor", href: "/guides/order-blood-test-without-doctor" },
      { label: "Quest blood test without a doctor", href: "/guides/quest-blood-test-without-doctor" },
      { label: "Quest or Labcorp?", href: "/guides/quest-or-labcorp" },
      { label: "Full blood panel cost", href: "/guides/full-blood-panel-cost" },
      { label: "ApoB test cost", href: "/guides/apob-test-cost" },
      { label: "Lp(a) test cost", href: "/guides/lpa-test-cost" },
      { label: "Pay for lab tests with USDC", href: "/guides/order-lab-tests-with-usdc" },
      { label: "Lab test MCP servers", href: "/guides/lab-test-mcp-servers" },
      { label: "All guides", href: "/guides" }
    ]
  },
  {
    heading: "Compare",
    links: [
      { label: "Labcorp alternatives", href: "/guides/labcorp-alternatives" },
      { label: "Quest alternatives", href: "/guides/quest-alternatives" },
      { label: "vs Labcorp OnDemand", href: "/compare/labcorp-ondemand" },
      { label: "vs Quest Health", href: "/compare/quest-health" },
      { label: "vs Function Health", href: "/compare/function-health" },
      { label: "vs TestWell", href: "/compare/testwell" },
      { label: "vs Walk-In Lab", href: "/compare/walk-in-lab" },
      { label: "vs Ulta Lab Tests", href: "/compare/ulta-lab-tests" },
      { label: "vs JustLabs", href: "/compare/just-labs" },
      { label: "vs Goodlabs", href: "/compare/goodlabs" },
      { label: "vs Picardo", href: "/compare/picardo" },
      { label: "All comparisons", href: "/compare" }
    ]
  },
  {
    heading: "Calculators",
    links: [
      { label: "HOMA-IR calculator", href: "/tools/homa-ir-calculator" },
      { label: "PhenoAge (biological age)", href: "/tools/phenoage-calculator" },
      { label: "FIB-4 calculator", href: "/tools/fib-4-calculator" },
      { label: "LDL calculator", href: "/tools/ldl-calculator" },
      { label: "All calculators", href: "/tools" }
    ]
  },
  {
    heading: "bloodwork.sh",
    links: [
      { label: "About", href: "/about" },
      { label: "MCP server", href: MCP_URL },
      { label: "llms.txt", href: "/llms.txt" }
    ]
  }
]

// The mark, the link columns, then the small print. The extra bottom padding below lg keeps it clear of the sticky copy
// button.
export const Footer = () => (
  <footer className="border-vein border-t">
    <div className="mx-auto flex max-w-[1440px] flex-col gap-12 px-4 pt-12 pb-32 sm:px-8 lg:pb-12">
      <div className="flex items-center gap-4">
        <img src="/brand/wordmark.svg" alt="bloodwork.sh" width={132} height={16} className="block h-4 w-auto" />
        <a href="https://bot-boyz.biz" className="font-mono text-ash text-sm no-underline hover:text-bone">
          from the Bot Boyz
        </a>
      </div>
      <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
        {COLUMNS.map((column) => (
          <div key={column.heading}>
            <p className="m-0 font-medium font-mono text-bone text-sm">{column.heading}</p>
            <ul className="mt-4 mb-0 grid list-none gap-2 p-0 text-ash text-sm">
              {column.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="no-underline hover:text-bone">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <p className="m-0 max-w-[70ch] text-ash text-sm leading-normal">
        bloodwork.sh orders lab tests through Junction, whose independent physicians sign each order; the draw and the
        testing happen at Quest or Labcorp. It isn’t medical advice or a substitute for a doctor. Talk to one about your
        results. For adults 18 and over.
      </p>
    </div>
  </footer>
)
