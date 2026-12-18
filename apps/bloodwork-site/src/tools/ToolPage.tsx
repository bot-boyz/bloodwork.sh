import { useEffect, useId, useRef, useState } from "react"
import { track } from "../analytics"
import { Band, H2, Lead, Page, Prose, Sources, Top, Who } from "../guides/GuidePages"
import { SetupPrompt } from "../hero/SetupPrompt"
import { useCopy } from "../hero/useCopy"
import { WHO } from "../labTests/catalog"
import { Graph, GraphBody } from "../mdxcn/ui/graph-frame"
import {
  CHOLESTEROL_MG_PER_MMOL,
  fib4,
  GLUCOSE_MG_PER_MMOL,
  homaIr,
  INSULIN_PMOL_PER_UIU,
  lipids,
  phenoAge,
  type PhenoAgeInput,
  TRIGLYCERIDES_MG_PER_MMOL
} from "./calc"
import type { ToolPage as Tool } from "./tools"

// A calculator's page (/tools/<slug>), prerendered (routes/tools.*.tsx) like an article: breadcrumbs, the answer first
// beside the calculator, then how to get the numbers (1: the setup prompt, 2: this calculator's panel prompt), the
// text, who can order and the sources. The calculator is a <form>, which the twin leaves out (its text carries the
// formula); it runs in the browser and sends nothing anywhere. Each prompt copy is a `prompt_copied {where}` event
// ("tool" for the setup prompt, "tool_panel" for the panel's, "tool_ask" for the ask under the answer), and a first
// result `calculated {tool}`.

const INPUT =
  "h-10 w-full min-w-0 rounded-sm border border-vein bg-void px-3 font-mono text-bone text-sm focus:border-arterial focus:outline-none"

// A positive number from what's typed, else undefined.
const numberOf = (text: string) => {
  const value = Number(text.replace(",", "."))

  return text.trim() !== "" && Number.isFinite(value) && value > 0 ? value : undefined
}

const Field = ({
  label,
  unit,
  value,
  onChange,
  units
}: {
  label: string
  unit: string
  value: string
  onChange: (value: string) => void
  units?: { readonly options: ReadonlyArray<string>; readonly onUnit: (unit: string) => void }
}) => {
  const id = useId()

  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-ash text-sm">
        {label}
      </label>
      <div className="flex min-w-0 items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={INPUT}
        />
        {units ? (
          <select
            aria-label={`${label} unit`}
            value={unit}
            onChange={(event) => units.onUnit(event.target.value)}
            className="h-10 shrink-0 rounded-sm border border-vein bg-void px-2 font-mono text-bone text-sm"
          >
            {units.options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          <span className="w-20 shrink-0 font-mono text-ash text-xs">{unit}</span>
        )}
      </div>
    </div>
  )
}

// The result line: the number once every field holds one, else what's missing.
const Result = ({ tool, label, value, note }: { tool: string; label: string; value?: string; note?: string }) => (
  <div className="mt-6 border-vein border-t pt-5" aria-live="polite">
    <p className="m-0 text-ash text-sm">{label}</p>
    <p data-result={tool} className="mt-1 mb-0 font-medium font-mono text-[2.5rem] text-arterial leading-none">
      {value ?? "—"}
    </p>
    <p className="mt-3 mb-0 text-ash text-sm">{note ?? "Fill in every field to see your result."}</p>
  </div>
)

// Sends `calculated {tool}` once per page view, at the first full result.
const useCalculated = (tool: string, ready: boolean) => {
  const sent = useRef(false)

  useEffect(() => {
    if (!ready || sent.current) return
    sent.current = true
    track("calculated", { tool })
  }, [tool, ready])
}

const Calculator = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div data-md="skip" className="min-w-0 self-start [--graph-surface:var(--crypt)]">
    <Graph title={title} className="bg-crypt">
      <GraphBody className="px-4 pt-6 pb-5 sm:px-6">
        <form data-calculator onSubmit={(event) => event.preventDefault()}>
          {children}
        </form>
      </GraphBody>
    </Graph>
    <p className="mt-3 mb-0 text-ash text-xs">Calculated in your browser. Nothing you type is sent anywhere.</p>
  </div>
)

const HomaIr = () => {
  const [glucose, setGlucose] = useState("")
  const [glucoseUnit, setGlucoseUnit] = useState("mg/dL")
  const [insulin, setInsulin] = useState("")
  const [insulinUnit, setInsulinUnit] = useState("uIU/mL")

  const g = numberOf(glucose)
  const i = numberOf(insulin)

  const score =
    g && i
      ? homaIr(
          glucoseUnit === "mg/dL" ? g : g * GLUCOSE_MG_PER_MMOL,
          insulinUnit === "uIU/mL" ? i : i / INSULIN_PMOL_PER_UIU
        )
      : undefined

  useCalculated("homa-ir", score !== undefined)

  return (
    <Calculator title="HOMA-IR calculator">
      <div className="grid gap-4">
        <Field
          label="Fasting glucose"
          unit={glucoseUnit}
          value={glucose}
          onChange={setGlucose}
          units={{ options: ["mg/dL", "mmol/L"], onUnit: setGlucoseUnit }}
        />
        <Field
          label="Fasting insulin"
          unit={insulinUnit}
          value={insulin}
          onChange={setInsulin}
          units={{ options: ["uIU/mL", "pmol/L"], onUnit: setInsulinUnit }}
        />
      </div>
      <Result
        tool="homa-ir"
        label="Your HOMA-IR"
        value={score?.toFixed(2)}
        note={score === undefined ? undefined : "Glucose (mg/dL) × insulin (uIU/mL) / 405, from one fasting draw."}
      />
    </Calculator>
  )
}

// The PhenoAge form's fields in the order a lab report groups them, each in the unit US reports use.
const PHENO_FIELDS: ReadonlyArray<{
  readonly key: keyof PhenoAgeInput
  readonly label: string
  readonly unit: string
  readonly group: string
}> = [
  { key: "age", label: "Age", unit: "years", group: "You" },
  { key: "albumin", label: "Albumin", unit: "g/dL", group: "CMP" },
  { key: "creatinine", label: "Creatinine", unit: "mg/dL", group: "CMP" },
  { key: "glucose", label: "Glucose", unit: "mg/dL", group: "CMP" },
  { key: "alp", label: "Alkaline phosphatase", unit: "U/L", group: "CMP" },
  { key: "lymphocytePercent", label: "Lymphocytes", unit: "%", group: "CBC" },
  { key: "mcv", label: "Mean cell volume (MCV)", unit: "fL", group: "CBC" },
  { key: "rdw", label: "Red cell distribution width (RDW)", unit: "%", group: "CBC" },
  { key: "wbc", label: "White blood cells (WBC)", unit: "x10E3/uL", group: "CBC" },
  { key: "crp", label: "hs-CRP", unit: "mg/L", group: "hs-CRP" }
]

const GROUPS = [...new Set(PHENO_FIELDS.map((field) => field.group))]

// Every field's number, once each holds one.
const inputOf = (values: Partial<Record<keyof PhenoAgeInput, string>>): PhenoAgeInput | undefined => {
  const read = (key: keyof PhenoAgeInput) => numberOf(values[key] ?? "")

  const input = {
    age: read("age"),
    albumin: read("albumin"),
    creatinine: read("creatinine"),
    glucose: read("glucose"),
    crp: read("crp"),
    lymphocytePercent: read("lymphocytePercent"),
    mcv: read("mcv"),
    rdw: read("rdw"),
    alp: read("alp"),
    wbc: read("wbc")
  }

  const { age, albumin, creatinine, glucose, crp, lymphocytePercent, mcv, rdw, alp, wbc } = input

  return age && albumin && creatinine && glucose && crp && lymphocytePercent && mcv && rdw && alp && wbc
    ? { age, albumin, creatinine, glucose, crp, lymphocytePercent, mcv, rdw, alp, wbc }
    : undefined
}

const years = (value: number) => `${value.toFixed(1)} ${value.toFixed(1) === "1.0" ? "year" : "years"}`

const PhenoAge = () => {
  const [values, setValues] = useState<Partial<Record<keyof PhenoAgeInput, string>>>({})

  const input = inputOf(values)
  const result = input ? phenoAge(input) : undefined
  const difference = result && input ? result.years - input.age : undefined

  useCalculated("phenoage", result !== undefined)

  return (
    <Calculator title="PhenoAge calculator">
      <div className="grid gap-6">
        {GROUPS.map((group) => (
          <fieldset key={group} className="m-0 grid gap-4 border-0 p-0 sm:grid-cols-2">
            <legend className="mb-3 p-0 font-mono text-bone text-xs uppercase tracking-[0.08em]">{group}</legend>
            {PHENO_FIELDS.filter((field) => field.group === group).map((field) => (
              <Field
                key={field.key}
                label={field.label}
                unit={field.unit}
                value={values[field.key] ?? ""}
                onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))}
              />
            ))}
          </fieldset>
        ))}
      </div>
      <Result
        tool="phenoage"
        label="Your PhenoAge"
        value={result ? years(result.years) : undefined}
        note={
          difference === undefined
            ? undefined
            : Math.abs(difference) < 0.05
              ? "The same as your age."
              : `${years(Math.abs(difference))} ${difference < 0 ? "younger" : "older"} than your age.`
        }
      />
    </Calculator>
  )
}

const Fib4 = () => {
  const [values, setValues] = useState({ age: "", ast: "", alt: "", platelets: "" })
  const [age, ast, alt, platelets] = [values.age, values.ast, values.alt, values.platelets].map(numberOf)
  const score = age && ast && alt && platelets ? fib4(age, ast, alt, platelets) : undefined

  useCalculated("fib-4", score !== undefined)

  const field = (key: keyof typeof values, label: string, unit: string) => (
    <Field
      label={label}
      unit={unit}
      value={values[key]}
      onChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
    />
  )

  return (
    <Calculator title="FIB-4 calculator">
      <div className="grid gap-4 sm:grid-cols-2">
        {field("age", "Age", "years")}
        {field("platelets", "Platelets", "x10E3/uL")}
        {field("ast", "AST", "U/L")}
        {field("alt", "ALT", "U/L")}
      </div>
      <Result
        tool="fib-4"
        label="Your FIB-4"
        value={score?.toFixed(2)}
        note={score === undefined ? undefined : "Age x AST / (platelets x square root of ALT)."}
      />
    </Calculator>
  )
}

const NOT_VALID = "not valid at these triglycerides"

const Lipids = () => {
  const [values, setValues] = useState({ total: "", hdl: "", triglycerides: "" })
  const [unit, setUnit] = useState("mg/dL")
  const unitId = useId()
  const mmol = unit === "mmol/L"
  const [total, hdl, triglycerides] = [values.total, values.hdl, values.triglycerides].map(numberOf)

  const result =
    total && hdl && triglycerides
      ? lipids(
          mmol ? total * CHOLESTEROL_MG_PER_MMOL : total,
          mmol ? hdl * CHOLESTEROL_MG_PER_MMOL : hdl,
          mmol ? triglycerides * TRIGLYCERIDES_MG_PER_MMOL : triglycerides
        )
      : undefined

  useCalculated("ldl", result !== undefined)

  const amount = (mgDl: number | undefined) =>
    mgDl === undefined ? NOT_VALID : `${(mmol ? mgDl / CHOLESTEROL_MG_PER_MMOL : mgDl).toFixed(mmol ? 2 : 0)} ${unit}`

  const ratio = (value: number | undefined) => (value === undefined ? NOT_VALID : value.toFixed(2))

  const field = (key: keyof typeof values, label: string) => (
    <Field
      label={label}
      unit={unit}
      value={values[key]}
      onChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
    />
  )

  const rows: ReadonlyArray<readonly [string, string]> = result
    ? [
        ["LDL (Friedewald)", amount(result.friedewald)],
        ["Non-HDL cholesterol", amount(result.nonHdl)],
        ["Remnant cholesterol", amount(result.remnant)],
        ["Total cholesterol / HDL", ratio(result.totalHdl)],
        ["Triglycerides / HDL", ratio(result.triglyceridesHdl)],
        ["LDL / HDL", ratio(result.ldlHdl)]
      ]
    : []

  return (
    <Calculator title="LDL calculator">
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <label htmlFor={unitId} className="text-ash text-sm">
            Units on your report
          </label>
          <select
            id={unitId}
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
            className="h-10 w-fit rounded-sm border border-vein bg-void px-2 font-mono text-bone text-sm"
          >
            <option>mg/dL</option>
            <option>mmol/L</option>
          </select>
        </div>
        {field("total", "Total cholesterol")}
        {field("hdl", "HDL cholesterol")}
        {field("triglycerides", "Triglycerides")}
      </div>
      <Result
        tool="ldl"
        label="Your LDL (NIH equation)"
        value={result ? amount(result.nih) : undefined}
        note={result ? "Valid up to 800 mg/dL of triglycerides (Sampson et al., 2020)." : undefined}
      />
      {result ? (
        <dl data-lipid-rows className="mt-5 mb-0 grid gap-2 font-mono text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-vein border-t pt-2">
              <dt className="text-ash">{label}</dt>
              <dd data-row={label} className="m-0 text-right text-bone">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </Calculator>
  )
}

const CALCULATORS: Record<Tool["slug"], () => React.ReactNode> = {
  "homa-ir-calculator": HomaIr,
  "phenoage-calculator": PhenoAge,
  "fib-4-calculator": Fib4,
  "ldl-calculator": Lipids
}

// A prompt to paste into an agent that has bloodwork.sh, with its copy button: this calculator's panel (`panel`, step 2
// below) or the ask to calculate it (`ask`, under the answer). Each copy is a `prompt_copied {where: "tool_<kind>"}`.
const PromptBox = ({ kind, title, prompt }: { kind: "panel" | "ask"; title: string; prompt: string }) => {
  const { copied, copy } = useCopy()

  const copyPrompt = () => {
    copy(prompt)
    track("prompt_copied", { where: `tool_${kind}` })
  }

  return (
    <div className="w-full min-w-0 [--graph-surface:var(--crypt)]">
      <Graph title={title} className="bg-crypt">
        <GraphBody className="px-4 pt-6 pb-5 sm:px-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <button
              type="button"
              data-prompt
              data-tool-prompt={kind}
              onClick={copyPrompt}
              className="block min-w-0 flex-1 cursor-copy whitespace-normal break-words rounded-sm border border-transparent bg-transparent p-2 text-left font-mono text-[13px] text-bone leading-[1.7] transition-colors hover:border-vein"
            >
              {prompt}
            </button>
            <button
              type="button"
              data-copy-tool-prompt={kind}
              onClick={copyPrompt}
              className="h-9 min-w-32 shrink-0 cursor-pointer rounded-sm border-0 bg-arterial px-4 font-medium font-mono text-sm text-void transition-colors hover:bg-bone"
            >
              {copied ? "Copied" : "Copy prompt"}
            </button>
            <span role="status" className="sr-only">
              {copied ? "Prompt copied" : ""}
            </span>
          </div>
        </GraphBody>
      </Graph>
    </div>
  )
}

const STEP =
  "flex size-7 shrink-0 items-center justify-center rounded-full border border-arterial font-mono text-arterial text-sm"

const GetTested = ({ page }: { page: Tool }) => (
  <Band id="get-tested" label="Get the numbers">
    <h2 className={H2}>Don’t have these numbers yet?</h2>
    <p className="mt-6 mb-0 max-w-[40rem] text-bone/85">
      Your AI agent can order{" "}
      {page.tests.map((test, at) => (
        <span key={test.path}>
          {at > 0 ? (at === page.tests.length - 1 ? " and " : ", ") : null}
          <a href={test.path}>{test.entry.name}</a>
        </span>
      ))}{" "}
      as one order at a Quest or Labcorp near you, through bloodwork.sh. You confirm by email and walk in for the draw.
    </p>
    <ol className="m-0 mt-10 grid max-w-[64rem] list-none gap-10 p-0">
      <li className="grid min-w-0 gap-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={STEP}>
            1
          </span>
          <span className="font-medium text-lg">Connect bloodwork.sh to your agent</span>
        </div>
        <SetupPrompt where="tool" />
      </li>
      <li className="grid min-w-0 gap-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={STEP}>
            2
          </span>
          <span className="font-medium text-lg">Give it this panel’s prompt</span>
        </div>
        <PromptBox kind="panel" title="Then ask it for the panel" prompt={page.prompt} />
      </li>
    </ol>
  </Band>
)

export const ToolPage = ({ page }: { page: Tool }) => {
  const Form = CALCULATORS[page.slug]

  return (
    <Page>
      <Top>
        <div className="min-w-0">
          <Lead page={page}>Updated {page.updated}.</Lead>
          <div id="ask" className="mt-10 max-w-[40rem]">
            <p className="mt-0 mb-4 text-bone/85">
              Already have bloodwork.sh set up? Ask your agent to calculate it for you.
            </p>
            <PromptBox kind="ask" title="Give this to your agent" prompt={page.ask} />
          </div>
        </div>
        <Form />
      </Top>
      <GetTested page={page} />
      <Band id="article">
        <article className="max-w-[44rem] [&>:first-child]:mt-0">
          <Prose body={page.body} />
        </article>
      </Band>
      <Who answer={WHO} />
      <Sources sources={page.sources} />
    </Page>
  )
}
