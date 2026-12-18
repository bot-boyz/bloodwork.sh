import "../globals.css"
import { usePirsch } from "../analytics"
import { Footer } from "../components/Footer"
import { Header } from "../components/Header"
import { Sandbox } from "../components/Sandbox"
import { useScrolled } from "../scrolled"
import { Breadcrumbs, Section, Setup, Table } from "./TestPage"
import { CATALOG, type HubPage as Hub, type LabPage as Lab, type PricingPage as Pricing } from "./catalog"

// A lab's page (/labs/<lab>), a hub (/tests/<hub>) and the price page (/pricing), prerendered (routes/labs.$lab.tsx,
// routes/tests.$slug.tsx, routes/pricing.tsx): the breadcrumbs, the answer first, then each question as a heading with
// its answer, and the price tables as mdxcn frames like the test pages'. Every fact, price included, is in the HTML; the JSON-LD (catalog.ts `ld`) repeats the
// breadcrumbs and the questions word for word.

// The questions without a table of their own, two to a row.
const Questions = ({ questions }: { questions: Lab["questions"] }) => (
  <section aria-label="Questions" className="border-vein border-t">
    <div className="mx-auto grid max-w-[1440px] gap-12 px-4 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-20">
      {questions.map(({ id, question, answer }) => (
        <div key={id} id={id} className="max-w-[40rem]">
          <h2 className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em]">{question}</h2>
          <p className="mt-6 mb-0 text-bone/85">{answer}</p>
        </div>
      ))}
    </div>
  </section>
)

const Lead = ({ page }: { page: Lab | Hub | Pricing }) => (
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
)

export const LabPage = ({ page }: { page: Lab }) => {
  usePirsch()
  useScrolled()
  const question = (id: string) => page.questions.find((q) => q.id === id)!

  return (
    <>
      <Sandbox />
      <Header home="/" />
      <main>
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-16 lg:py-24">
          <Lead page={page} />
          <Setup ask={page.ask} />
        </div>

        <Section id="tests" title={question("tests").question} answer={question("tests").answer}>
          <Table
            title={`${page.name} · card price`}
            headers={["Test", "Card", "Code"]}
            rows={page.rows.map((row) => ({
              key: row.page.path,
              cells: [
                <a key="name" href={row.page.path}>
                  {row.name}
                </a>,
                <span key="card" className="text-arterial">
                  {row.card}
                </span>,
                <span key="code" className="font-mono text-ash">
                  {row.codes.join(", ")}
                </span>
              ]
            }))}
          />
          <p className="mt-6 mb-0 text-bone/85">
            Wallet prices and the other lab’s are on the <a href="/pricing">price page</a>.
          </p>
        </Section>

        <Questions questions={page.questions.filter((q) => q.id !== "tests")} />
      </main>
      <Footer />
    </>
  )
}

// A hub: its tests and panels with each one's lowest card price at each lab, then the questions under the table.
export const HubPage = ({ page }: { page: Hub }) => {
  usePirsch()
  useScrolled()

  return (
    <>
      <Sandbox />
      <Header home="/" />
      <main>
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-16 lg:py-24">
          <Lead page={page} />
          <Setup ask={page.ask} />
        </div>

        <div className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-8 lg:pb-20">
          <div className="max-w-[60rem]">
            <Table
              title={`${page.label} · lowest card price`}
              headers={["Test or panel", "Quest", "Labcorp"]}
              rows={page.rows.map((row) => ({
                key: row.page.path,
                cells: [
                  <a key="name" href={row.page.path}>
                    {row.name}
                  </a>,
                  ...row.lows.map((low, index) => (
                    <span key={index === 0 ? "quest" : "labcorp"} className="text-arterial">
                      {low}
                    </span>
                  ))
                ]
              }))}
            />
          </div>
        </div>

        <Questions questions={page.questions} />

        {page.medlineplus.length ? (
          <section id="measures" aria-labelledby="measures-title" className="border-vein border-t">
            <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-8 lg:py-20">
              <h2 id="measures-title" className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em]">
                Where can I read what these tests measure?
              </h2>
              <p className="mt-6 mb-0 max-w-[40rem] text-bone/85">
                MedlinePlus, from the US National Library of Medicine, explains what each measures and what results can
                mean. bloodwork.sh doesn’t interpret results; talk to a doctor about yours.
              </p>
              <ul className="mt-6 mb-0 grid gap-2 pl-6 text-bone/85 sm:grid-cols-2">
                {page.medlineplus.map((link) => (
                  <li key={link.url}>
                    <a href={link.url}>MedlinePlus on the {link.name}</a>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}
      </main>
      <Footer />
    </>
  )
}

export const PricingPage = ({ page }: { page: Pricing }) => {
  usePirsch()
  useScrolled()

  return (
    <>
      <Sandbox />
      <Header home="/" />
      <main>
        <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-8 lg:py-24">
          <Lead page={page} />
          <p className="mt-6 mb-0 text-bone/85">
            <a href="/pricing.csv" download>
              Download every state’s price (CSV)
            </a>
            , or see each lab’s tests: <a href="/labs/quest">Quest</a>, <a href="/labs/labcorp">Labcorp</a>.
          </p>
          <div className="mt-12 max-w-[60rem]">
            <Table
              title="Prices · Quest and Labcorp"
              headers={["Test", "Lab", "Card", "Wallet", "Code"]}
              rows={page.rows.map((row) => ({
                key: row.key,
                cells: [
                  <a key="name" href={row.page.path}>
                    {row.name}
                  </a>,
                  row.lab,
                  <span key="card" className="text-arterial">
                    {row.card}
                  </span>,
                  row.wallet,
                  <span key="code" className="font-mono text-ash">
                    {row.code}
                  </span>
                ]
              }))}
            />
          </div>
        </div>

        <Questions questions={page.questions} />
      </main>
      <Footer />
    </>
  )
}
