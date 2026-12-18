import { SECTIONS } from "../content"
import { GraphTable } from "../mdxcn/graph-table"

type Flag = "normal" | "high" | "low" | "critical"

// A sample, labelled as one: plausible values and adult reference ranges, not a real patient's results.
const SAMPLE: readonly (readonly [string, string, string, string, Flag])[] = [
  ["ApoB", "112", "mg/dL", "< 90", "high"],
  ["Lp(a)", "38", "nmol/L", "< 75", "normal"],
  ["HbA1c", "5.4", "%", "< 5.7", "normal"],
  ["Ferritin", "18", "ng/mL", "30 – 400", "low"],
  ["TSH", "2.10", "mIU/L", "0.45 – 4.50", "normal"],
  ["Vitamin D", "31", "ng/mL", "30 – 100", "normal"],
  ["hs-CRP", "0.6", "mg/L", "< 1.0", "normal"],
  ["Potassium", "6.4", "mmol/L", "3.5 – 5.3", "critical"]
]

const FLAGS: Record<Flag, { mark: string; text: string; className: string }> = {
  normal: { mark: "·", text: "normal", className: "text-ash" },
  high: { mark: "▲", text: "high", className: "text-plasma" },
  low: { mark: "▲", text: "low", className: "text-plasma" },
  critical: { mark: "●", text: "critical", className: "text-arterial" }
}

const FlagCell = ({ flag }: { flag: Flag }) => {
  const { mark, text, className } = FLAGS[flag]

  return (
    <span className={className}>
      <span aria-hidden="true">{mark}</span> {text}
    </span>
  )
}

export const Results = () => (
  <section id={SECTIONS.results} aria-labelledby="results-title" className="border-vein border-t">
    <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-28">
      <div className="max-w-[34rem]">
        <h2 id="results-title" className="m-0 font-medium text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
          Results go to you first. We keep no copy.
        </h2>
        <p className="mt-6 mb-0 text-bone/85">
          Your agent gets the results as parsed data: each marker and its value, unit, reference range and flag, plus
          the lab’s original PDF.
        </p>
        <p className="mt-4 mb-0 text-bone/85">
          They come to you first, and to your agent only if you said yes when you confirmed the order. We keep your
          name, contact details and order ids, and no copy of the results on our own infrastructure.
        </p>
      </div>
      <div className="min-w-0">
        <GraphTable
          title="Results · specimen 0001 · sample"
          headers={["Marker", "Result", "Flag", "Reference"]}
          align={["left", "right", "left", "left"]}
          className="text-xs sm:text-sm"
          rows={SAMPLE.map(([name, value, unit, range, flag]) => [
            name,
            <span key="value">
              <span className={flag === "normal" ? undefined : FLAGS[flag].className}>{value}</span>{" "}
              <span className="text-ash">{unit}</span>
            </span>,
            <FlagCell key="flag" flag={flag} />,
            <span key="range" className="text-ash">
              {range}
            </span>
          ])}
        />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 font-mono text-ash text-sm">
          <span
            aria-hidden="true"
            className="inline-flex items-center gap-2 border border-vein bg-crypt px-3 py-1.5 text-bone"
          >
            report.pdf
            <span className="text-ash">the lab’s PDF</span>
          </span>
          <span>Sample values, not a real patient.</span>
        </div>
      </div>
    </div>
  </section>
)
