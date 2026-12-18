import { FAQ_PAY, SECTIONS } from "../content"
import { ENTRIES as CATALOG_ENTRIES, pathOf } from "../labTests/list"
import { Faq as FaqFigure } from "../mdxcn/faq"
import { Graph, GraphBody } from "../mdxcn/ui/graph-frame"

const COLUMNS = ["bloodwork.sh", "Quest Health", "Labcorp OnDemand", "Function"]

const ROWS = [
  { label: "Your agent orders and books", values: [true, false, false, false] },
  { label: "Your agent pays from its wallet", values: [true, false, false, false] },
  { label: "Results reach your agent without an export", values: [true, false, false, false] },
  { label: "A physician signs every order", values: [true, true, true, true] }
]

const ENTRIES = [
  {
    question: "Is this real?",
    answer: (
      <p>
        It’s a working demo, in sandbox mode on purpose. Every order runs the whole flow (quote, emailed consent,
        payment, booking, results) on our lab partner’s test lab, so no blood is drawn and no money moves. Pay with the
        card 4242 4242 4242 4242 or testnet funds.
      </p>
    )
  },
  {
    question: "How is this different from Quest Health or Labcorp OnDemand?",
    answer: (
      <p>
        Here your agent searches, books and pays across both labs, and reads the results as data if you allow it. On{" "}
        <a href="https://www.questhealth.com">Quest Health</a> or{" "}
        <a href="https://www.ondemand.labcorp.com">Labcorp OnDemand</a> you pick a test yourself, a physician approves
        it, and the results appear in your account there. Each one covers its own lab.
      </p>
    )
  },
  {
    question: "How is this different from Function?",
    answer: (
      <p>
        Here your agent gets the structured results itself as soon as they’re in, and reads them alongside everything
        else it knows about you. <a href="https://www.functionhealth.com">Function</a> keeps your results inside it: to
        get them to your agent you export them yourself, as the PDF or numbers you pull out of it, then prompt your
        agent to read them.
      </p>
    )
  },
  {
    question: "Which states can I order in?",
    answer: (
      <p>
        Every state except New York, New Jersey and Rhode Island, where{" "}
        <a href="https://support.junction.com/articles/2062260524-lab-testing-availability-in-ny-nj-and-ri">
          our lab partner can’t place these orders
        </a>
        . You need to be 18 or older.
      </p>
    )
  },
  {
    question: "What does a test cost?",
    answer: (
      <p>
        Each test and panel has a page with its price at Quest and Labcorp, what it reports and how long results take.{" "}
        {(["test", "panel"] as const).map((kind) => (
          <span key={kind}>
            <a href={`/${kind}s`}>{kind === "test" ? "Blood tests" : "Panels"}</a>:{" "}
            {CATALOG_ENTRIES.filter((entry) => entry.kind === kind).map((entry, index) => (
              <span key={entry.slug}>
                {index > 0 ? ", " : ""}
                <a href={pathOf(entry)}>{entry.name}</a>
              </span>
            ))}
            {kind === "test" ? ". " : ""}
          </span>
        ))}
        . For several tests at once, your agent’s quote has the total, with the physician’s order and the draw paid
        once. Those are the labs’ real prices; in the sandbox a quote is priced by the test lab, and a wallet pays $0.01
        for any order.
      </p>
    )
  },
  {
    id: FAQ_PAY,
    question: "How do I pay?",
    answer: (
      <p>
        Your agent pays from its wallet, over <a href="https://x402.org">x402</a> (USDC) or{" "}
        <a href="https://mpp.dev">MPP</a>, $0.01 in testnet funds. If it has no wallet, it sends you the quote’s page
        and you pay there through Stripe Checkout, with the test card 4242 4242 4242 4242.
      </p>
    )
  },
  {
    question: "What do you keep about me?",
    answer: (
      <p>
        Your name, contact details and the order ids from our lab partner, and those are deleted on a schedule. We don’t
        store your results. When you confirm an order by email, you choose whether your agent can see them.
      </p>
    )
  },
  {
    question: "What does the physician do?",
    answer: (
      <p>
        An independent physician reviews and signs every order, since a lab won’t draw blood without one. If a result
        comes back in the critical range,{" "}
        <a href="https://docs.junction.com/lab/results/critical-results">the lab calls that physician</a>, who follows
        up with you.
      </p>
    )
  },
  {
    question: "Who is the lab partner?",
    answer: (
      <p>
        <a href="https://www.junction.com">Junction</a>. It holds the Quest and Labcorp accounts, runs the physician
        network and books your appointment. We built the part your agent talks to: the MCP server, the payments and the
        page where you finish an order yourself.
      </p>
    )
  }
]

// From md up: one real table (a header row, a row per question, Yes or No in each cell under the drawn mark), so
// the markdown twin gets a GFM table and a quoted chunk says which product has what.
const CompareTable = () => (
  <Graph title="Compared">
    <GraphBody className="overflow-x-auto overflow-y-hidden">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className="pb-3">
              <span className="sr-only">Feature</span>
            </th>
            {COLUMNS.map((column) => (
              <th
                key={column}
                scope="col"
                className={`pb-3 pl-4 text-right align-bottom font-normal ${column === COLUMNS[0] ? "text-graph-accent" : "text-graph-muted"}`}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="py-1 text-left align-baseline font-normal text-foreground">
                {row.label}
              </th>
              {row.values.map((value, index) => (
                <td
                  key={COLUMNS[index]}
                  className={`py-1 pl-4 text-right align-baseline ${value ? (index === 0 ? "text-graph-accent" : "text-foreground") : "text-graph-frame"}`}
                >
                  <span aria-hidden="true">{value ? "✓" : "–"}</span>
                  <span className="sr-only">{value ? "Yes" : "No"}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </GraphBody>
  </Graph>
)

// Phones: the comparison's four columns don't fit, so each row lists who has it and who doesn't.
const CompareList = () => (
  <Graph title="Compared">
    <GraphBody>
      <ul className="m-0 flex list-none flex-col gap-5 p-0">
        {ROWS.map((row) => {
          const yes = COLUMNS.filter((_, i) => row.values[i])
          const no = COLUMNS.filter((_, i) => !row.values[i])

          return (
            <li key={row.label} className="flex flex-col gap-1">
              <span className="text-bone">{row.label}</span>
              <span className="text-arterial">✓ {yes.join(", ")}</span>
              {no.length > 0 ? <span className="text-ash">– {no.join(", ")}</span> : null}
            </li>
          )
        })}
      </ul>
    </GraphBody>
  </Graph>
)

export const Faq = () => (
  <section id={SECTIONS.faq} aria-labelledby="faq-title" className="border-vein border-t">
    <div className="mx-auto grid max-w-[1440px] gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-28">
      <div className="max-w-[34rem]">
        <h2 id="faq-title" className="m-0 font-medium text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
          Questions
        </h2>
        <p className="mt-6 mb-0 text-bone/85">
          How it compares with the services you might already use, where it works, and what happens to your data.
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-12">
        <div className="md:hidden" data-md="skip">
          <CompareList />
        </div>
        <div className="hidden md:block">
          <CompareTable />
        </div>
        <FaqFigure entries={ENTRIES} className="font-sans text-base" />
      </div>
    </div>
  </section>
)
