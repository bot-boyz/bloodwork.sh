import "../globals.css"
import { track, usePirsch } from "../analytics"
import { Footer } from "../components/Footer"
import { Header } from "../components/Header"
import { Sandbox } from "../components/Sandbox"
import { MCP_URL, SETUP_PROMPT } from "../content"
import { useCopy } from "../hero/useCopy"
import { Graph, GraphBody } from "../mdxcn/ui/graph-frame"
import { useScrolled } from "../scrolled"
import {
  CATALOG,
  type Crumb,
  type IndexPage as Index,
  LAB_NAMES,
  money,
  priceText,
  type TestPage as Page,
  turnaroundText
} from "./catalog"
import type { Lab, MarkerRow } from "./snapshot"

// A test's or panel's page (/tests/<slug>, /panels/<slug>) and their index pages (/tests, /panels), prerendered
// (routes/tests.*.tsx, routes/panels.*.tsx): the answer first, the setup prompt with its copy button, then each
// question people ask as a heading with its answer, and the price and results tables as mdxcn frames. Every fact,
// price included, is in the HTML.

const LABS: ReadonlyArray<Lab> = ["quest", "labcorp"]

// The setup prompt's copy button; each copy is a `prompt_copied {where: "catalog"}` event.
const CopyButton = () => {
  const { copied, copy } = useCopy()

  return (
    <button
      type="button"
      data-copy={SETUP_PROMPT}
      onClick={() => {
        track("prompt_copied", { where: "catalog" })
        copy(SETUP_PROMPT)
      }}
      className="shrink-0 cursor-copy rounded-sm border border-arterial bg-transparent px-3 py-1.5 font-mono text-arterial text-sm transition-colors hover:bg-arterial hover:text-void"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  )
}

// The setup prompt with its copy button, then what to ask the agent for, where there's one thing to ask.
export const Setup = ({ ask }: { ask?: string }) => (
  <div id="setup" className="min-w-0 self-end [--graph-surface:var(--crypt)]">
    <Graph title="Give this to your agent" className="bg-crypt">
      <GraphBody className="px-4 pt-6 pb-5 sm:px-6">
        <div className="flex items-center gap-4">
          <pre data-prompt className="m-0 min-w-0 flex-1 overflow-x-auto font-mono text-[13px] text-bone leading-[1.7]">
            {SETUP_PROMPT}
          </pre>
          <CopyButton />
        </div>
      </GraphBody>
    </Graph>
    {ask ? (
      <p className="mt-4 mb-0 text-bone/85">
        Then ask it: <span className="font-mono text-bone">“{ask}”</span>.
      </p>
    ) : null}
  </div>
)

// Each step a link up, the page itself plain: the trail its BreadcrumbList names.
export const Breadcrumbs = ({ crumbs }: { crumbs: ReadonlyArray<Crumb> }) => (
  <nav aria-label="Breadcrumb" className="mb-4 font-mono text-ash text-sm">
    <ol className="m-0 flex list-none flex-wrap gap-x-2 p-0">
      {crumbs.map((crumb, index) => (
        <li key={crumb.name}>
          {index > 0 ? <span aria-hidden="true">/ </span> : null}
          {crumb.path === undefined ? (
            <span aria-current="page">{crumb.name}</span>
          ) : (
            <a href={crumb.path} className="text-ash no-underline hover:text-bone">
              {crumb.name}
            </a>
          )}
        </li>
      ))}
    </ol>
  </nav>
)

export const Section = ({
  id,
  title,
  answer,
  children
}: {
  id: string
  title: string
  answer: string
  children?: React.ReactNode
}) => (
  <section id={id} aria-labelledby={`${id}-title`} className="border-vein border-t">
    <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-20">
      <div className="max-w-[34rem]">
        <h2 id={`${id}-title`} className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em] sm:text-3xl">
          {title}
        </h2>
        <p className="mt-6 mb-0 text-bone/85">{answer}</p>
      </div>
      {children ? <div className="min-w-0">{children}</div> : null}
    </div>
  </section>
)

export type Row = { readonly key: string; readonly cells: ReadonlyArray<React.ReactNode> }

export const Table = ({
  title,
  headers,
  rows
}: {
  title: string
  headers: ReadonlyArray<string>
  rows: ReadonlyArray<Row>
}) => (
  <Graph title={title} className="text-xs sm:text-sm">
    <GraphBody className="overflow-x-auto px-3 py-6 sm:px-6 sm:py-8">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className="whitespace-nowrap px-3 pb-3 text-left font-normal text-ash">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-vein border-t">
              {row.cells.map((cell, column) => (
                <td key={headers[column]} className="whitespace-nowrap px-3 py-2.5 align-baseline">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </GraphBody>
  </Graph>
)

export const TestPage = ({ page }: { page: Page }) => {
  usePirsch()
  useScrolled()
  const { entry, test } = page
  const question = (id: string) => page.questions.find((q) => q.id === id)!
  const versions = LABS.flatMap((lab) => test[lab].map((version) => ({ lab, version })))

  return (
    <>
      <Sandbox />
      <Header home="/" />
      <main>
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-16 lg:py-24">
          <div className="max-w-[40rem]">
            <Breadcrumbs crumbs={page.crumbs} />
            <h1 className="m-0 font-medium text-[length:clamp(2rem,4vw,3rem)] leading-[1.1] tracking-[-0.02em]">
              {page.heading}
            </h1>
            <p className="mt-6 mb-0 text-bone text-lg">{page.answer}</p>
            <p className="mt-4 mb-0 font-mono text-ash text-sm">
              Prices checked {CATALOG.checked}, from the lab catalog bloodwork.sh quotes from.
            </p>
          </div>
          <Setup ask={entry.ask} />
        </div>

        <Section id="cost" title={question("cost").question} answer={question("cost").answer}>
          <Table
            title={`Prices · ${entry.name}`}
            headers={["Lab", "Test", "Code", "Card", "Wallet", "Results in"]}
            rows={versions.map(({ lab, version }) => ({
              key: `${lab}-${version.code}`,
              cells: [
                LAB_NAMES[lab],
                version.name,
                <span key="code" className="font-mono text-ash">
                  {version.code}
                </span>,
                <span key="card" className="whitespace-nowrap text-arterial">
                  {priceText(version, "card_cents")}
                </span>,
                <span key="wallet" className="whitespace-nowrap">
                  {priceText(version, "wallet_cents")}
                </span>,
                <span key="tat" className="whitespace-nowrap">
                  {turnaroundText(version) ?? "not stated"}
                </span>
              ]
            }))}
          />
        </Section>

        <Section id="reports" title={question("reports").question} answer={question("reports").answer}>
          <Table
            title={`Results · ${entry.name}`}
            headers={["Lab", "Code", "Result", "LOINC", "Unit"]}
            rows={versions.flatMap(({ lab, version }) =>
              version.reports.map((report) => ({
                key: `${lab}-${version.code}-${report.name}`,
                cells: [
                  LAB_NAMES[lab],
                  <span key="code" className="font-mono text-ash">
                    {version.code}
                  </span>,
                  report.name,
                  <span key="loinc" className="font-mono">
                    {report.loinc ?? "none"}
                  </span>,
                  report.unit ?? ""
                ]
              }))
            )}
          />
        </Section>

        <section aria-label="Before you order" className="border-vein border-t">
          <div className="mx-auto grid max-w-[1440px] gap-12 px-4 py-16 sm:px-8 lg:grid-cols-3 lg:gap-16 lg:py-20">
            {(["turnaround", "fasting", "who"] as const).map((id) => (
              <div key={id} id={id}>
                <h2 className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em]">{question(id).question}</h2>
                <p className="mt-6 mb-0 text-bone/85">{question(id).answer}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="order" aria-labelledby="order-title" className="border-vein border-t">
          <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-8 lg:py-20">
            <h2 id="order-title" className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em] sm:text-3xl">
              How do I order {page.a} with my agent?
            </h2>
            <p className="mt-6 mb-0 max-w-[40rem] text-bone/85">
              Your agent does the ordering through bloodwork.sh’s MCP server; you confirm by email and walk in for the
              draw.
            </p>
            <ol className="mt-8 mb-0 grid max-w-[60rem] list-decimal gap-4 pl-6 text-bone/85 marker:font-mono marker:text-ash">
              <li>Give your agent the setup prompt above. It connects the MCP server, {MCP_URL}.</li>
              <li>
                Ask it to “{entry.ask}”. It finds the test at Quest and Labcorp, a patient service center near your ZIP
                with an open time, and quotes you the total.
              </li>
              <li>Confirm by email. The link also asks whether your agent may see your results.</li>
              <li>Your agent pays from its wallet over MPP or x402, or sends you a card checkout page.</li>
              <li>Walk into the patient service center at the time you booked.</li>
              <li>Your results come to you, and to your agent if you said yes.</li>
            </ol>
          </div>
        </section>

        {page.retest.length ? (
          <section id="retest" aria-labelledby="retest-title" className="border-vein border-t">
            <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-8 lg:py-20">
              <h2 id="retest-title" className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em] sm:text-3xl">
                {question("retest").question}
              </h2>
              {page.retest.map((r) => (
                <p key={r.after} className="mt-6 mb-0 max-w-[44rem] text-bone/85">
                  {r.before}
                  <a href={r.url}>{r.title}</a>
                  {r.after}
                </p>
              ))}
              <p className="mt-6 mb-0 max-w-[44rem] text-ash text-sm">
                Quoted from the guideline as published. bloodwork.sh doesn’t advise on when to test; ask a doctor what
                applies to you.
              </p>
            </div>
          </section>
        ) : null}

        {entry.medlineplus ? (
          <section id="measures" aria-labelledby="measures-title" className="border-vein border-t">
            <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-8 lg:py-20">
              <h2 id="measures-title" className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em] sm:text-3xl">
                What does the {page.label} measure?
              </h2>
              <p className="mt-6 mb-0 max-w-[40rem] text-bone/85">
                MedlinePlus, from the US National Library of Medicine, explains what it measures and what results can
                mean: <a href={entry.medlineplus}>MedlinePlus on the {page.label}</a>. bloodwork.sh doesn’t interpret
                results; talk to a doctor about yours.
              </p>
            </div>
          </section>
        ) : null}
      </main>
      <Footer />
    </>
  )
}

// An index page (/tests, /panels): the answer beside the setup prompt, /tests's hubs, every page of its kind with its
// lowest price at each lab, a link to the other index, then every test or panel the labs run that quote can order
// (`markers`), each with its lab, its code and the price of an order of it alone.
export const IndexPage = ({ page, markers }: { page: Index; markers: ReadonlyArray<MarkerRow> }) => {
  usePirsch()
  useScrolled()
  const other = page.kind === "test" ? "panel" : "test"

  return (
    <>
      <Sandbox />
      <Header home="/" />
      <main>
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 pt-16 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-16 lg:pt-24">
          <div className="max-w-[44rem]">
            <Breadcrumbs crumbs={page.crumbs} />
            <h1 className="m-0 font-medium text-[length:clamp(2rem,4vw,3rem)] leading-[1.1] tracking-[-0.02em]">
              {page.heading}
            </h1>
            <p className="mt-6 mb-0 text-bone text-lg">{page.answer}</p>
            <p className="mt-4 mb-0 font-mono text-ash text-sm">Prices checked {CATALOG.checked}.</p>
          </div>
          <Setup ask={page.ask} />
        </div>
        <div className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-8 lg:pb-24">
          {page.hubs.length ? (
            <nav aria-labelledby="hubs-title" className="mt-12 max-w-[60rem]">
              <h2 id="hubs-title" className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em]">
                Tests by group
              </h2>
              <ul className="mt-6 mb-0 grid list-none gap-4 p-0 sm:grid-cols-2">
                {page.hubs.map((hub) => (
                  <li key={hub.path} className="border-vein border-t pt-4">
                    <a href={hub.path} className="font-medium text-lg">
                      {hub.label}
                    </a>
                    <p className="mt-1 mb-0 text-ash text-sm">
                      {hub.what}, from {money(hub.low)}
                    </p>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <div className="mt-12 max-w-[60rem]">
            <Table
              title={`${page.kind}s · lowest price`}
              headers={[page.kind === "test" ? "Test" : "Panel", "Quest", "Labcorp"]}
              rows={page.rows.map((row) => ({
                key: row.page.path,
                cells: [
                  <a key="name" href={row.page.path}>
                    {row.name}
                  </a>,
                  ...row.lows.map((low, index) => (
                    <span key={LABS[index]} className="text-arterial">
                      {low}
                    </span>
                  ))
                ]
              }))}
            />
          </div>
          <p className="mt-10 mb-0 text-bone/85">
            See also the <a href={`/${other}s`}>blood {other}s</a>, every price on the <a href="/pricing">price page</a>
            , or each lab’s list (<a href="/labs/quest">Quest</a>, <a href="/labs/labcorp">Labcorp</a>).
          </p>
          <section id="catalog" aria-labelledby="catalog-title" className="mt-16 max-w-[60rem]">
            <h2 id="catalog-title" className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em]">
              Every {page.kind} Quest and Labcorp run that your agent can order
            </h2>
            <p className="mt-4 mb-8 text-bone/85">
              The {markers.length.toLocaleString("en-US")} {page.kind}s in the lab catalog bloodwork.sh quotes from,
              with each lab’s own code. A price is the whole order of that one {page.kind}, by card, with the
              physician’s order and the draw included; a range means it depends on your state.
            </p>
            <Table
              title={`every ${page.kind} · ${markers.length.toLocaleString("en-US")}`}
              headers={[page.kind === "test" ? "Test" : "Panel", "Lab", "Code", "Price"]}
              rows={markers.map((marker) => ({
                key: `${marker.lab}-${marker.code}`,
                cells: [
                  marker.name,
                  LAB_NAMES[marker.lab],
                  marker.code,
                  <span key="price" className="text-arterial">
                    {marker.card_cents.low === marker.card_cents.high
                      ? money(marker.card_cents.low)
                      : `${money(marker.card_cents.low)}–${money(marker.card_cents.high)}`}
                  </span>
                ]
              }))}
            />
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
