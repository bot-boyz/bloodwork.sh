// The comparisons (/compare/<slug>) and the articles (/guides/<slug>) by slug: pure data, so pages.ts (and through it
// the Worker) can import it. Their content is in compare/*.ts and articles/*.md.

export const COMPARISONS = [
  "goodlabs",
  "quest-health",
  "labcorp-ondemand",
  "function-health",
  "picardo",
  "testwell",
  "just-labs",
  "walk-in-lab",
  "ulta-lab-tests",
  "quest-vs-labcorp-apob"
] as const

export type ComparisonSlug = (typeof COMPARISONS)[number]

export const ARTICLES = [
  "order-blood-test-with-claude",
  "order-blood-test-with-chatgpt",
  "apob-test-cost",
  "lpa-test-cost",
  "order-blood-test-without-doctor",
  "quest-blood-test-without-doctor",
  "full-blood-panel-cost",
  "quest-or-labcorp",
  "labcorp-alternatives",
  "quest-alternatives",
  "lab-test-mcp-servers",
  "blood-test-results-in-claude",
  "pay-for-blood-test-x402",
  "pay-for-blood-test-mpp",
  "order-lab-tests-with-crypto",
  "order-lab-tests-with-stablecoin",
  "order-lab-tests-with-ousd",
  "order-lab-tests-with-usdc",
  "liver-function-test",
  "tsh-blood-test",
  "lipid-panel-blood-test",
  "cbc-blood-test",
  "cmp-blood-test",
  "psa-test",
  "crp-blood-test",
  "ferritin-blood-test",
  "testosterone-test",
  "a1c-test"
] as const

export type ArticleSlug = (typeof ARTICLES)[number]
