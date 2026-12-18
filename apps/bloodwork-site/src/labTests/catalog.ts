// A test or panel page's facts, from the snapshot (catalog.json) and the list (list.ts): every sentence the page, its
// JSON-LD and its meta description state, built once here so they can't disagree, and the index pages' rows. Prices
// are quote's own (see snapshot.ts).

import { ORIGIN } from "../../pages"
import { SOURCES } from "../guides/sources"
import data from "./catalog.json"
import { ENTRIES, type Entry, HUBS, pathOf } from "./list"
import { RETEST } from "./retest"
import type { Lab, Snapshot, TestSnapshot, Version } from "./snapshot"

export const CATALOG: Snapshot = data

export const LAB_NAMES: Record<Lab, string> = { quest: "Quest", labcorp: "Labcorp" }

const LABS: ReadonlyArray<Lab> = ["quest", "labcorp"]

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export const money = (cents: number) => USD.format(cents / 100)

/** The lowest and highest of a version's prices across the states we serve; undefined if it has none. */
export const spread = (version: Version, key: "card_cents" | "wallet_cents") => {
  const all = version.prices.map((price) => price[key])

  return all.length === 0 ? undefined : { low: Math.min(...all), high: Math.max(...all) }
}

/** "$231.02", or "$200.00–$231.02" where the price depends on the state; "no price" where Junction has none. */
export const priceText = (version: Version, key: "card_cents" | "wallet_cents") => {
  const range = spread(version, key)

  if (!range) return "no price"

  return range.low === range.high ? money(range.low) : `${money(range.low)}–${money(range.high)}`
}

/** "4 days (6 at most)", or undefined where Junction's catalog doesn't say. */
export const turnaroundText = ({ turnaround_days: { typical, worst } }: Version) => {
  if (typical === null) return undefined

  const days = `${typical} day${typical === 1 ? "" : "s"}`

  return worst !== null && worst !== typical ? `${days} (${worst} at most)` : days
}

// A first word with a capital in it is left as it's written ("hs-CRP").
export const capital = (text: string) => (/^\S*[A-Z]/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1))

const list = (items: ReadonlyArray<string>) =>
  items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`

export const WHO =
  "Adults 18 and over in every US state except New York, New Jersey and Rhode Island, where our lab partner can't place these orders. An independent physician signs every order, so you don't need your own doctor's order."

const FASTING = "Every bloodwork.sh order is booked as a fasting draw: water only for 8 to 12 hours beforehand."

/** A breadcrumb trail's step: its name and path (none for the page itself). */
export type Crumb = { readonly name: string; readonly path?: string }

export const breadcrumbList = (crumbs: ReadonlyArray<Crumb>) => ({
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map((crumb, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: crumb.name,
    ...(crumb.path === undefined ? {} : { item: `${ORIGIN}${crumb.path}` })
  }))
})

export type Question = { readonly id: string; readonly question: string; readonly answer: string }

export const faqPage = (questions: ReadonlyArray<Question>) => ({
  "@type": "FAQPage",
  mainEntity: questions.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer }
  }))
})

export type TestPage = ReturnType<typeof testPage>

// `label` is what the page calls it ("ApoB test", "lipid panel"); `spelled` spells an abbreviated name out, once, in the
// description ("a CMP (comprehensive metabolic panel)"). The LOINC codes are shown when every version's are the same
// set, so the result compares across labs. `retest` quotes each guideline's interval: a sentence per guideline, its
// title linking the source.
export const testPage = (entry: Entry) => {
  const test: TestSnapshot | undefined = CATALOG.tests[entry.slug]

  if (!test) throw new Error(`catalog.json has no ${entry.slug}: run apps/bloodwork's sync:tests`)

  const name = entry.name
  const kind = entry.kind === "test" ? " test" : ""
  const label = `${name}${kind}`
  const article = entry.article ?? (/^[aeiouAEIOU]/.test(name) ? "an" : "a")
  const a = `${article} ${label}`

  const spelled =
    /^[A-Z]+$/.test(name) && entry.fullName
      ? `${article} ${name} (${entry.fullName.charAt(0).toLowerCase()}${entry.fullName.slice(1)})${kind}`
      : a

  const lows = LABS.flatMap((lab) => {
    const cards = test[lab].flatMap((version) => spread(version, "card_cents")?.low ?? [])

    return cards.length === 0 ? [] : [{ lab, low: Math.min(...cards), several: test[lab].length > 1 }]
  })

  const prices = test.quest.concat(test.labcorp).flatMap((version) => version.prices.map((price) => price.card_cents))
  const varies = test.quest.concat(test.labcorp).some((version) => version.prices.length > 1)

  const atLabs = list(
    lows.map(({ lab, low, several }) => `${several || varies ? "from " : ""}${money(low)} at ${LAB_NAMES[lab]}`)
  )

  const sets = new Set(
    LABS.flatMap((lab) =>
      test[lab].map((version) =>
        version.reports.map((report) => `${report.loinc ?? "?"}|${report.name}|${report.unit ?? ""}`).join(" ")
      )
    )
  )

  const shared = sets.size === 1 ? test.quest[0]?.reports : undefined

  const turnarounds = LABS.flatMap((lab) => {
    const text = test[lab][0] && turnaroundText(test[lab][0])

    return text ? [`${text} at ${LAB_NAMES[lab]}`] : []
  })

  const path = pathOf(entry)

  const crumbs: ReadonlyArray<Crumb> = [
    { name: "Home", path: "/" },
    entry.kind === "test" ? { name: "Blood tests", path: "/tests" } : { name: "Blood panels", path: "/panels" },
    { name: capital(label) }
  ]

  const single = test.quest.length === 1 && test.labcorp.length === 1

  const retest = (RETEST[entry.slug] ?? []).map(({ source, population, quote }) => {
    const { title, publisher, url } = SOURCES[source]

    return { source, url, title, before: `For ${population}, the `, after: ` (${publisher}) says: “${quote}”` }
  })

  const answers = {
    cost: `${capital(a)} ordered through bloodwork.sh costs ${atLabs}. That's the whole order for this one ${entry.kind}, paid in cash: the lab's charge, the physician who signs the order and the blood draw, plus bloodwork.sh's fee. ${
      varies ? "The price depends on your state." : "The price is the same in every state we serve."
    } An agent paying from its wallet (MPP or x402) pays 3% less.`,
    reports: shared
      ? `Both labs report ${list(shared.map((r) => `${r.name}${r.unit ? ` in ${r.unit}` : ""}${r.loinc ? ` (LOINC ${r.loinc})` : ""}`))}, so results from either lab compare.`
      : single
        ? `Each lab's version reports its own set of results, ${list(LABS.map((lab) => `${test[lab][0]!.reports.length} at ${LAB_NAMES[lab]}`))}; the table lists each with its LOINC code.`
        : "Each lab's version reports the results below, with their LOINC codes.",
    turnaround: turnarounds.length
      ? `Results typically take ${list(turnarounds)}, by Junction's catalog.`
      : `Junction's catalog doesn't state a turnaround for this ${entry.kind}.`,
    fasting: FASTING,
    who: WHO
  }

  return {
    entry,
    test,
    a,
    label,
    path,
    url: `${ORIGIN}${path}`,
    markdown: `${path}.md`,
    title: `${capital(label)} price at Quest and Labcorp, ordered by your agent | bloodwork.sh`,
    heading: `${capital(label)} price at Quest and Labcorp`,
    description: `${capital(spelled)} through bloodwork.sh costs ${atLabs}, cash pay with the physician's order and the draw included. Your AI agent orders it, books the draw and pays.`,
    answer: `${capital(a)} costs ${atLabs} through bloodwork.sh, cash pay, with the physician's order and the draw included. Your AI agent orders it: it finds a draw time near you, quotes the total and pays.`,
    questions: [
      { id: "cost", question: `What does ${a} cost?`, answer: answers.cost },
      { id: "reports", question: `What does the ${label} report?`, answer: answers.reports },
      { id: "turnaround", question: `How long do ${name} results take?`, answer: answers.turnaround },
      { id: "fasting", question: `Do I need to fast for ${a}?`, answer: answers.fasting },
      { id: "who", question: `Who can order ${a} here?`, answer: answers.who },
      ...(retest.length
        ? [
            {
              id: "retest",
              question: `When do guidelines say to ${entry.kind === "test" ? `retest ${name}` : `repeat the ${label}`}?`,
              answer: retest.map((r) => `${r.before}${r.title}${r.after}`).join(" ")
            }
          ]
        : [])
    ],
    retest,
    crumbs,
    low: Math.min(...prices),
    high: Math.max(...prices)
  }
}

export const TEST_PAGES_DATA = ENTRIES.map(testPage)

/**
 * The page's JSON-LD: the breadcrumbs, the test, the product with each lab version's price as an offer, and the
 * questions.
 */
export const jsonLd = (page: TestPage) => {
  const offers = LABS.flatMap((lab) =>
    page.test[lab].flatMap((version) => {
      const range = spread(version, "card_cents")

      if (!range) return []

      const price = (cents: number) => (cents / 100).toFixed(2)

      return [
        {
          "@type": "Offer",
          name: `${LAB_NAMES[lab]}: ${version.name} (${version.code})`,
          priceCurrency: "USD",
          ...(range.low === range.high
            ? { price: price(range.low) }
            : {
                priceSpecification: {
                  "@type": "PriceSpecification",
                  minPrice: price(range.low),
                  maxPrice: price(range.high),
                  priceCurrency: "USD"
                }
              }),
          url: page.url
        }
      ]
    })
  )

  return {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbList(page.crumbs),
      {
        "@type": "MedicalTest",
        name: capital(page.label),
        ...(page.entry.fullName ? { alternateName: page.entry.fullName } : {}),
        url: page.url
      },
      {
        "@type": "Product",
        name: `${capital(page.label)} at Quest or Labcorp`,
        description: page.description,
        url: page.url,
        brand: { "@type": "Brand", name: "bloodwork.sh" },
        offers: {
          "@type": "AggregateOffer",
          priceCurrency: "USD",
          lowPrice: (page.low / 100).toFixed(2),
          highPrice: (page.high / 100).toFixed(2),
          offerCount: offers.length,
          offers
        }
      },
      faqPage(page.questions)
    ]
  }
}

const WALLET = "An agent paying from its wallet (MPP or x402) pays 3% less than by card."

// A page's lowest card price at each lab, for the index and hub tables.
const indexRow = (page: TestPage) => ({
  page,
  name: capital(page.entry.name),
  lows: LABS.map((lab) => {
    const cards = page.test[lab].flatMap((version) => spread(version, "card_cents")?.low ?? [])

    return cards.length === 0 ? "no price" : money(Math.min(...cards))
  })
})

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

// Whether every result a test reports at a lab is among a panel's results there, by LOINC, at both labs.
const inPanel = (test: TestPage, panel: TestPage) =>
  LABS.every((lab) => {
    const loincs = new Set(panel.test[lab].flatMap((version) => version.reports.map((report) => report.loinc)))

    return test.test[lab].some((version) => version.reports.every((report) => loincs.has(report.loinc)))
  })

export type HubPage = ReturnType<typeof hubPage>

/**
 * A hub (/tests/<hub>): every test and panel filed under it with its lowest card price at each lab, then the questions:
 * the cost, an order of several, what its panels report (and which of its single tests' results they include), fasting
 * and who can order; MedlinePlus's pages on what they measure, where the entries have one.
 */
export const hubPage = ({ slug, name }: (typeof HUBS)[number]) => {
  const pages = TEST_PAGES_DATA.filter((page) => page.entry.hubs.includes(slug))
  const tests = pages.filter((page) => page.entry.kind === "test")
  const panels = pages.filter((page) => page.entry.kind === "panel")
  const path = `/tests/${slug}`
  const label = `${name} blood tests`
  const noun = label.toLowerCase()

  const what = list([
    count(tests.length, `${name.toLowerCase()} test`),
    ...(panels.length ? [count(panels.length, "panel")] : [])
  ])

  const low = Math.min(...pages.map((page) => page.low))

  const reports = (panel: TestPage) => {
    const [quest, labcorp] = LABS.map((lab) => panel.test[lab][0]?.reports.length ?? 0)
    const covered = tests.filter((test) => inPanel(test, panel)).map((test) => test.entry.name)

    const counts =
      quest === labcorp ? `${quest} results at each lab` : `${quest} results at Quest and ${labcorp} at Labcorp`

    return `The ${panel.label} reports ${counts}.${
      covered.length === 0
        ? ""
        : ` Its results include ${list(covered)}, also ${covered.length === 1 ? "a single test" : "single tests"} on this page.`
    }`
  }

  const questions: ReadonlyArray<Question> = [
    {
      id: "cost",
      question: `What do ${noun} cost here?`,
      answer: `From ${money(low)} for the whole order of one, cash pay: the lab's charge, the physician who signs the order and the blood draw, plus bloodwork.sh's fee. The table shows each one's lowest card price at Quest and at Labcorp, and its page has every version's price by state. ${WALLET}`
    },
    {
      id: "several",
      question: "What does an order of several cost?",
      answer: `Each price in the table is a whole order of that one ${panels.length ? "test or panel" : "test"}. The physician's order and the draw are charged once per order at a lab, so a quote for several together at one lab costs less than their prices added. Your agent's quote gives the exact total before you consent.`
    },
    ...(panels.length
      ? [
          {
            id: "panels",
            question: "How is a panel different from a single test?",
            answer: `A panel is one order code that reports several results, priced as one test. ${panels.map(reports).join(" ")}`
          }
        ]
      : []),
    { id: "fasting", question: `Do I need to fast for ${noun}?`, answer: FASTING },
    { id: "who", question: `Who can order ${noun} here?`, answer: WHO }
  ]

  const crumbs: ReadonlyArray<Crumb> = [
    { name: "Home", path: "/" },
    { name: "Blood tests", path: "/tests" },
    { name: label }
  ]

  const heading = `${label} at Quest and Labcorp, with prices`

  return {
    hub: slug,
    label,
    what,
    low,
    path,
    url: `${ORIGIN}${path}`,
    markdown: `${path}.md`,
    title: `${heading} | bloodwork.sh`,
    heading,
    description: `The ${what} bloodwork.sh orders at Quest and Labcorp, from ${money(low)}, cash pay with the physician's order and the draw included. Your AI agent orders them and books the draw.`,
    answer: `bloodwork.sh orders these ${what} at Quest and Labcorp, from ${money(low)} for the whole order of one, cash pay with the physician's order and the draw included. Your AI agent orders them, and a quote for several at one lab pays the physician's order and the draw once.`,
    ask: `order my ${noun}`,
    rows: pages.map(indexRow),
    questions,
    medlineplus: pages.flatMap((page) =>
      page.entry.medlineplus ? [{ name: page.label, url: page.entry.medlineplus }] : []
    ),
    crumbs,
    ld: {
      "@context": "https://schema.org",
      "@graph": [
        breadcrumbList(crumbs),
        {
          "@type": "ItemList",
          name: heading,
          itemListElement: pages.map((page, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: capital(page.label),
            url: page.url
          }))
        },
        faqPage(questions)
      ]
    }
  }
}

export const HUB_PAGES_DATA = HUBS.map(hubPage)

export type IndexPage = ReturnType<typeof indexPage>

/**
 * An index (/tests, /panels): every page of its kind with its lowest card price at each lab. /tests is the hub of
 * hubs: the hubs first, then the tests; the panels are /panels's alone, so no two pages list the same rows.
 */
export const indexPage = (kind: Entry["kind"]) => {
  const pages = TEST_PAGES_DATA.filter((page) => page.entry.kind === kind)
  const path = `/${kind}s`
  const noun = kind === "test" ? "blood tests" : "blood panels"
  const what = `${pages.length} ${noun}`
  const low = Math.min(...pages.map((page) => page.low))
  const heading = `${capital(noun)} at Quest and Labcorp, with prices`
  const crumbs: ReadonlyArray<Crumb> = [{ name: "Home", path: "/" }, { name: capital(noun) }]

  return {
    kind,
    path,
    url: `${ORIGIN}${path}`,
    markdown: `${path}.md`,
    title: `${heading} | bloodwork.sh`,
    heading,
    description: `The ${what} bloodwork.sh orders at Quest and Labcorp, from ${money(low)}, cash pay with the physician's order and the draw included. Your AI agent orders them.`,
    answer: `bloodwork.sh has a page for each of these ${what}, from ${money(low)} for the whole order of one, cash pay, with the physician's order and the draw included. Your AI agent orders them; a quote for several together pays the physician's order and the draw once.`,
    ask: kind === "test" ? "order my blood tests" : "order my blood panel",
    hubs: kind === "test" ? HUB_PAGES_DATA : [],
    rows: pages.map(indexRow),
    crumbs,
    ld: { "@context": "https://schema.org", "@graph": [breadcrumbList(crumbs)] }
  }
}

export const INDEX_PAGES_DATA = [indexPage("test"), indexPage("panel")]

/** "$231.02", or "$200.00–$231.02" for the lowest and highest of `cents`. */
const rangeText = (cents: ReadonlyArray<number>) => {
  const low = Math.min(...cents)
  const high = Math.max(...cents)

  return low === high ? money(low) : `${money(low)}–${money(high)}`
}

export type LabPage = ReturnType<typeof labPage>

/**
 * A lab's page (/labs/quest, /labs/labcorp): every entry with a version at that lab, its codes and its card price for
 * an order of it alone (lowest to highest across its versions and states), how the per-order fees work, finding a
 * patient service center and who can order.
 */
export const labPage = (lab: Lab) => {
  const name = LAB_NAMES[lab]
  const path = `/labs/${lab}`

  const rows = TEST_PAGES_DATA.flatMap((page) => {
    const versions = page.test[lab]
    const cards = versions.flatMap((version) => version.prices.map((price) => price.card_cents))

    return cards.length === 0
      ? []
      : [
          {
            page,
            name: capital(page.label),
            codes: versions.map((version) => version.code),
            card: rangeText(cards),
            low: Math.min(...cards)
          }
        ]
  })

  const low = Math.min(...rows.map((row) => row.low))
  const count = `${rows.length} blood tests and panels`

  const questions: ReadonlyArray<Question> = [
    {
      id: "tests",
      question: `Which ${name} tests can my agent order?`,
      answer: `These ${count}, each with its ${name} code and the card price for an order of that one test. Where the price depends on your state, the table shows the lowest to the highest.`
    },
    {
      id: "fees",
      question: `How do the per-order fees work at ${name}?`,
      answer: `Each price in the table is the whole order of that one test or panel: ${name}'s charge for it, the physician's order and the blood draw, plus bloodwork.sh's fee. The physician's order and the draw are charged once per order, so a quote for several ${name} tests together costs less than the sum of their prices here. ${WALLET}`
    },
    {
      id: "centers",
      question: `How do I find a ${name} patient service center?`,
      answer: `Your agent finds one. From your ZIP, bloodwork.sh lists ${name} patient service centers within 25 miles (up to 100 if you ask), nearest first, each with its open draw times. Your agent books the time when it places the order, and you walk in then. It can't book mobile or at-home draws.`
    },
    { id: "who", question: `Who can order ${name} tests here?`, answer: WHO },
    {
      id: "order",
      question: "How does ordering through an agent work?",
      answer: `Give your agent the setup prompt and ask for the tests you want at ${name}. It quotes the total and emails you a link to consent, which also asks whether your agent may see your results. Then it pays from its wallet or sends you a card checkout page, and books your draw. Your results come to you, and to your agent if you said yes.`
    }
  ]

  const crumbs: ReadonlyArray<Crumb> = [{ name: "Home", path: "/" }, { name: "Blood tests", path: "/tests" }, { name }]

  return {
    lab,
    name,
    path,
    url: `${ORIGIN}${path}`,
    markdown: `${path}.md`,
    title: `${name} blood tests without a doctor's visit, ordered by your agent | bloodwork.sh`,
    heading: `${name} blood tests without a doctor's visit`,
    description: `The ${count} your AI agent can order at ${name} through bloodwork.sh, from ${money(low)}, cash pay with the physician's order and the draw included. It finds a ${name} center near you and books the draw.`,
    answer: `Your AI agent can order any of these ${count} at ${name} through bloodwork.sh, from ${money(low)} for the whole order of one, cash pay. An independent physician signs the order, so you don't need your own doctor's, and you walk into a ${name} patient service center for the draw.`,
    ask: `order my blood tests at ${name}`,
    rows,
    questions,
    crumbs,
    ld: { "@context": "https://schema.org", "@graph": [breadcrumbList(crumbs), faqPage(questions)] }
  }
}

export const LAB_PAGES_DATA = LABS.map(labPage)

export type PricingPage = typeof PRICING_PAGE_DATA

const PRICING_ROWS = TEST_PAGES_DATA.flatMap((page) =>
  LABS.flatMap((lab) =>
    page.test[lab].map((version) => ({
      key: `${page.path}-${lab}-${version.code}`,
      page,
      name: capital(page.label),
      lab: LAB_NAMES[lab],
      code: version.code,
      card: priceText(version, "card_cents"),
      wallet: priceText(version, "wallet_cents")
    }))
  )
)

const pricingQuestions: ReadonlyArray<Question> = [
  {
    id: "fees",
    question: "How do the per-order fees work?",
    answer: `Each price is the whole order of that one test or panel at that lab: the lab's charge for it, the physician's order and the blood draw, plus bloodwork.sh's fee. The physician's order and the draw are charged once per order at a lab, so a quote for several tests at one lab costs less than the sum of their prices here. ${WALLET}`
  },
  {
    id: "exact",
    question: "Is this the price I'll pay?",
    answer: `These prices come from the lab catalog bloodwork.sh quotes from, checked ${CATALOG.checked}. Your agent's quote gives the exact total for your tests and state before you consent, and nothing is charged before payment.`
  }
]

const pricingCrumbs: ReadonlyArray<Crumb> = [{ name: "Home", path: "/" }, { name: "Prices" }]

const PRICING_DESCRIPTION = `Estimated cash prices for the ${ENTRIES.length} blood tests and panels bloodwork.sh orders at Quest and Labcorp, by card and by agent wallet, with every state's price in a CSV.`

/** The price page (/pricing): one row per lab version, its card and wallet price; each state's in the CSV. */
export const PRICING_PAGE_DATA = {
  path: "/pricing",
  url: `${ORIGIN}/pricing`,
  markdown: "/pricing.md",
  title: "Blood test prices at Quest and Labcorp | bloodwork.sh",
  heading: "Blood test prices at Quest and Labcorp",
  description: PRICING_DESCRIPTION,
  answer: `The estimated cash price of each of the ${ENTRIES.length} blood tests and panels bloodwork.sh orders, at Quest and at Labcorp, by card and from an agent's wallet. They're estimates; where a price varies by state, a range shows it, and the CSV has every state's.`,
  rows: PRICING_ROWS,
  questions: pricingQuestions,
  crumbs: pricingCrumbs,
  ld: {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Dataset",
        name: "bloodwork.sh blood test prices at Quest and Labcorp",
        description: PRICING_DESCRIPTION,
        url: `${ORIGIN}/pricing`,
        dateModified: CATALOG.checked,
        isAccessibleForFree: true,
        creator: { "@type": "Organization", name: "bloodwork.sh", url: ORIGIN },
        distribution: { "@type": "DataDownload", contentUrl: `${ORIGIN}/pricing.csv`, encodingFormat: "text/csv" }
      },
      breadcrumbList(pricingCrumbs),
      faqPage(pricingQuestions)
    ]
  }
}

// A CSV field, quoted where it holds a comma, a quote or a line break (RFC 4180).
const csvField = (field: string) => (/[",\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field)

/** /pricing.csv: one row per entry, lab version and state priced, prices in dollars. */
export const pricingCsv = () =>
  `${[
    "kind,slug,name,lab,code,version,state,card_usd,wallet_usd",
    ...TEST_PAGES_DATA.flatMap(({ entry, test, label }) =>
      LABS.flatMap((lab) =>
        test[lab].flatMap((version) =>
          version.prices.flatMap((price) =>
            price.states.map((state) =>
              [
                entry.kind,
                entry.slug,
                capital(label),
                lab,
                version.code,
                version.name,
                state,
                (price.card_cents / 100).toFixed(2),
                (price.wallet_cents / 100).toFixed(2)
              ]
                .map(csvField)
                .join(",")
            )
          )
        )
      )
    )
  ].join("\n")}\n`
