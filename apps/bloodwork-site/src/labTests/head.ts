// A catalog page's head (routes/tests.*.tsx, routes/panels.*.tsx, routes/labs.$lab.tsx, routes/pricing.tsx, and the
// comparisons, articles and calculators: routes/compare.*.tsx, routes/guides.*.tsx, routes/tools.*.tsx), and a test's or panel's JSON-LD (the breadcrumbs, the test, a Product
// whose offers are each lab version's price, the questions), or the index, hub, lab or price page's own (`ld`).
import { ORIGIN } from "../content"
import type { AboutPage } from "../guides/about"
import type { ArticlePage } from "../guides/articles"
import type { ComparisonPage } from "../guides/compare"
import type { GuideIndexPage } from "../guides/indexes"
import { pageHead } from "../head"
import type { ToolPage } from "../tools/tools"
import { type HubPage, type IndexPage, jsonLd, type LabPage, type PricingPage, type TestPage } from "./catalog"

export const catalogHead = (
  page:
    | TestPage
    | IndexPage
    | HubPage
    | LabPage
    | PricingPage
    | ComparisonPage
    | ArticlePage
    | AboutPage
    | GuideIndexPage
    | ToolPage
) =>
  pageHead({
    title: page.title,
    description: page.description,
    path: page.path,
    markdown: page.markdown,
    og: [
      { property: "og:title", content: page.heading },
      { property: "og:description", content: page.description },
      { property: "og:image", content: `${ORIGIN}/og.png` },
      { name: "twitter:card", content: "summary_large_image" }
    ],
    ...("test" in page
      ? { jsonLd: JSON.stringify(jsonLd(page)) }
      : "ld" in page
        ? { jsonLd: JSON.stringify(page.ld) }
        : {})
  })
