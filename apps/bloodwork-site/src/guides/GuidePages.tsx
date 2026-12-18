import "../globals.css"
import { Fragment } from "react"
import { usePirsch } from "../analytics"
import { Footer } from "../components/Footer"
import { Header } from "../components/Header"
import { Sandbox } from "../components/Sandbox"
import { SetupPrompt } from "../hero/SetupPrompt"
import { Breadcrumbs, Setup, Table } from "../labTests/TestPage"
import { CATALOG, LAB_NAMES, money, spread, WHO } from "../labTests/catalog"
import { Graph, GraphBody } from "../mdxcn/ui/graph-frame"
import { useScrolled } from "../scrolled"
import type { ArticlePage as Article } from "./articles"
import type { ComparisonPage as Comparison } from "./compare"
import type { GuideIndexPage as GuideIndex } from "./indexes"
import type { Block, Inline } from "./prose"

// A comparison (/compare/<slug>), an article (/guides/<slug>) and their indexes, prerendered (routes/compare.*.tsx,
// routes/guides.*.tsx) like the catalog pages: breadcrumbs, the answer first beside the setup prompt, then the matrix
// or the article, who can order, and the sources each page cites with the day we read them. Every fact is in the
// HTML; the JSON-LD repeats the breadcrumbs, the questions and the article's headline word for word.

export const Text = ({ parts }: { parts: ReadonlyArray<Inline> }) =>
  parts.map((part) => {
    if (part.kind === "text") return <Fragment key={part.key}>{part.text}</Fragment>

    if (part.kind === "code")
      return (
        <code key={part.key} className="font-mono text-bone">
          {part.text}
        </code>
      )

    return (
      <a key={part.key} href={part.href}>
        {part.text}
      </a>
    )
  })

export const H2 = "m-0 font-medium text-2xl leading-tight tracking-[-0.01em] sm:text-3xl"

// An entry's lowest card price at each lab, linked to its page: the `{prices:…}` block.
const PriceTable = ({ pages }: { pages: Extract<Block, { kind: "prices" }>["pages"] }) => (
  <Table
    title="Lowest card price"
    headers={["Test or panel", LAB_NAMES.quest, LAB_NAMES.labcorp]}
    rows={pages.map((page) => ({
      key: page.path,
      cells: [
        <a key="name" href={page.path}>
          {page.heading.replace(/ price at Quest and Labcorp$/, "")}
        </a>,
        ...(["quest", "labcorp"] as const).map((lab) => {
          const lows = page.test[lab].flatMap((version) => spread(version, "card_cents")?.low ?? [])

          return (
            <span key={lab} className="text-arterial">
              {lows.length ? money(Math.min(...lows)) : "no price"}
            </span>
          )
        })
      ]
    }))}
  />
)

export const Prose = ({ body }: { body: ReadonlyArray<Block> }) =>
  body.map((block) => {
    const key = block.key

    switch (block.kind) {
      case "h2":
        return (
          <h2 key={key} id={block.id} className={`mt-14 mb-0 ${H2}`}>
            {block.text}
          </h2>
        )
      case "h3":
        return (
          <h3 key={key} id={block.id} className="mt-10 mb-0 font-medium text-xl leading-tight">
            {block.text}
          </h3>
        )
      case "p":
        return (
          <p key={key} className="mt-6 mb-0 text-bone/85">
            <Text parts={block.inline} />
          </p>
        )
      case "quote":
        return (
          <blockquote key={key} className="mx-0 mt-6 mb-0 border-arterial border-l-2 pl-5 text-bone">
            <Text parts={block.inline} />
          </blockquote>
        )
      case "code":
        return (
          <pre
            key={key}
            data-lang={block.lang}
            className="mt-6 mb-0 overflow-x-auto border border-vein bg-crypt p-4 font-mono text-bone text-sm"
          >
            <code>{block.text}</code>
          </pre>
        )
      case "setup":
        return (
          <div key={key} className="mt-8">
            <SetupPrompt where="article" />
          </div>
        )
      case "ul":
      case "ol": {
        const List = block.kind
        const style = block.kind === "ul" ? "list-disc" : "list-decimal marker:font-mono"

        return (
          <List key={key} className={`mt-6 mb-0 grid gap-3 pl-6 text-bone/85 marker:text-ash ${style}`}>
            {block.items.map((item) => (
              <li key={item.key}>
                <Text parts={item.inline} />
              </li>
            ))}
          </List>
        )
      }
    }

    return (
      <div key={key} className="mt-8">
        <PriceTable pages={block.pages} />
      </div>
    )
  })

export const Lead = ({
  page,
  children
}: {
  page: { crumbs: Article["crumbs"]; heading: string; answer: ReadonlyArray<Inline> }
  children?: React.ReactNode
}) => (
  <div className="max-w-[40rem]">
    <Breadcrumbs crumbs={page.crumbs} />
    <h1 className="m-0 font-medium text-[length:clamp(2rem,4vw,3rem)] leading-[1.1] tracking-[-0.02em]">
      {page.heading}
    </h1>
    <p className="mt-6 mb-0 text-bone text-lg">
      <Text parts={page.answer} />
    </p>
    {children ? <p className="mt-4 mb-0 font-mono text-ash text-sm">{children}</p> : null}
  </div>
)

export const Top = ({ children }: { children: React.ReactNode }) => (
  <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-16 lg:py-24">
    {children}
  </div>
)

export const Band = ({ id, label, children }: { id: string; label?: string; children: React.ReactNode }) => (
  <section id={id} aria-label={label} className="border-vein border-t">
    <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-8 lg:py-20">{children}</div>
  </section>
)

export const Sources = ({ sources }: { sources: Article["sources"] }) =>
  sources.length ? (
    <Band id="sources" label="Sources">
      <h2 className={H2}>Sources</h2>
      <ol className="mt-6 mb-0 grid max-w-[60rem] list-decimal gap-3 pl-6 text-bone/85 marker:font-mono marker:text-ash">
        {sources.map((source) => (
          <li key={source.id}>
            <a href={source.url}>{source.title}</a>, {source.publisher}. Checked {source.checked}.
          </li>
        ))}
      </ol>
    </Band>
  ) : null

export const Who = ({ answer }: { answer: string }) => (
  <Band id="who">
    <h2 className={H2}>Who can order through bloodwork.sh?</h2>
    <p className="mt-6 mb-0 max-w-[40rem] text-bone/85">{answer}</p>
  </Band>
)

// The comparisons and articles were written as if bloodwork.sh sold tests; this says they're examples, above the fold.
const Example = ({ kind }: { kind: "comparison" | "article" }) => (
  <div className="mx-auto max-w-[1440px] px-4 pt-10 sm:px-8">
    <p className="m-0 max-w-[48rem] border border-arterial px-5 py-4 text-bone">
      <strong className="font-medium text-arterial">This is an example {kind} page.</strong> bloodwork.sh is a sandbox
      demo and doesn't sell tests. The page shows what it would say if it did, with prices as checked on the dates
      below.
    </p>
  </div>
)

export const Page = ({ children }: { children: React.ReactNode }) => {
  usePirsch()
  useScrolled()

  return (
    <>
      <Sandbox />
      <Header home="/" />
      <main>{children}</main>
      <Footer />
    </>
  )
}

// The matrix: a row's label, then each column's cell, wrapping (unlike the price tables, these are sentences).
const Matrix = ({ page }: { page: Comparison }) => (
  <Graph title={`${page.columns[0]} · ${page.columns[1]}`} className="text-sm">
    <GraphBody className="overflow-x-auto px-3 py-6 sm:px-6 sm:py-8">
      <table className="w-full min-w-[34rem] border-collapse">
        <thead>
          <tr>
            <th scope="col" className="w-[22%] px-3 pb-3 text-left font-normal text-ash">
              <span className="sr-only">Compared</span>
            </th>
            {page.columns.map((column) => (
              <th key={column} scope="col" className="w-[39%] px-3 pb-3 text-left font-normal text-ash">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {page.rows.map((row) => (
            <tr key={row.label} className="border-vein border-t">
              <th scope="row" className="px-3 py-3 text-left align-top font-normal text-ash">
                {row.label}
              </th>
              {row.cells.map((cell, column) => (
                <td key={page.columns[column]} className="px-3 py-3 align-top text-bone">
                  <Text parts={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </GraphBody>
  </Graph>
)

export const ComparisonPage = ({ page }: { page: Comparison }) => (
  <Page>
    <Example kind="comparison" />
    <Top>
      <Lead page={page}>
        Their facts checked {page.checked}, each linked below. Our prices are from the lab catalog bloodwork.sh quotes
        from, checked {CATALOG.checked}.
      </Lead>
      <Setup ask={page.ask} />
    </Top>
    <Band id="matrix" label="Side by side">
      <div className="max-w-[64rem]">
        <Matrix page={page} />
      </div>
    </Band>
    <section aria-label="Questions" className="border-vein border-t">
      <div className="mx-auto grid max-w-[1440px] gap-12 px-4 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-20">
        {page.questions.map((question) => (
          <div key={question.id} id={question.id} className="max-w-[40rem]">
            <h2 className="m-0 font-medium text-2xl leading-tight tracking-[-0.01em]">{question.question}</h2>
            <p className="mt-6 mb-0 text-bone/85">
              <Text parts={question.inline} />
            </p>
          </div>
        ))}
      </div>
    </section>
    <Sources sources={page.sources} />
  </Page>
)

export const ArticlePage = ({
  page,
  example = false
}: {
  page: Pick<Article, "crumbs" | "heading" | "answer" | "updated" | "ask" | "body" | "sources">
  example?: boolean
}) => (
  <Page>
    {example ? <Example kind="article" /> : null}
    <Top>
      <Lead page={page}>Updated {page.updated}.</Lead>
      <Setup ask={page.ask} />
    </Top>
    <Band id="article">
      <article className="max-w-[44rem] [&>:first-child]:mt-0">
        <Prose body={page.body} />
      </article>
    </Band>
    <Who answer={WHO} />
    <Sources sources={page.sources} />
  </Page>
)

export const GuideIndexPage = ({ page }: { page: GuideIndex }) => (
  <Page>
    <Top>
      <Lead page={{ ...page, answer: [{ key: "0", kind: "text", text: page.answer }] }} />
      <Setup ask="order my blood tests" />
    </Top>
    <Band id="pages" label={page.heading}>
      <ul className="m-0 grid max-w-[64rem] list-none gap-6 p-0 sm:grid-cols-2">
        {page.items.map((item) => (
          <li key={item.path} className="border-vein border-t pt-4">
            <a href={item.path} className="font-medium text-lg">
              {item.heading}
            </a>
            <p className="mt-1 mb-0 text-ash text-sm">{item.description}</p>
          </li>
        ))}
      </ul>
    </Band>
    <Who answer={WHO} />
  </Page>
)
