import { SECTIONS, STATS } from "../content"
import { Hairline, type Idle } from "../figures/Hairline"
import { confirm } from "../figures/confirm"
import { connect } from "../figures/connect"
import { draw } from "../figures/draw"
import type { FigureDef } from "../figures/hairline/kernel.js"
import { pay } from "../figures/pay"
import { quote } from "../figures/quote"
import { results } from "../figures/results"
import { SetupPrompt } from "../hero/SetupPrompt"

type Step = { figure: FigureDef; idle: Idle; tag: string; title: string; body: React.ReactNode }

const STEPS: Step[] = [
  {
    figure: connect,
    idle: { kind: "toggle", delay: 0 },
    tag: "connect",
    title: "Connect your agent",
    body: <SetupPrompt where="how_it_works" />
  },
  {
    figure: quote,
    idle: { kind: "toggle", delay: 1000 },
    tag: "quote",
    title: "Ask for a test",
    body: (
      <>
        Your agent finds the test and a patient service center near your ZIP with an open time, out of{" "}
        {STATS.map((stat, i) => (
          <span key={stat.label}>
            {i > 0 ? " and " : null}
            <a href={stat.href} className="text-bone">
              {stat.value} {stat.label}
            </a>
          </span>
        ))}
        , and quotes you the total.
      </>
    )
  },
  {
    figure: confirm,
    idle: { kind: "toggle", delay: 2000 },
    tag: "confirm",
    title: "Confirm by email",
    body: "One magic link verifies your email, records your consent, and asks whether your agent may see your results."
  },
  {
    figure: pay,
    idle: { kind: "steps", delay: 0 },
    tag: "pay",
    title: "Pay",
    body: "Your agent pays $0.01 in testnet funds from its own wallet via x402 or MPP, or you pay on a checkout page with the test card 4242 4242 4242 4242."
  },
  {
    figure: draw,
    idle: { kind: "steps", delay: 400 },
    tag: "draw",
    title: "Get drawn",
    body: "The test lab stands in for your visit to the patient service center and moves the order on by itself within minutes."
  },
  {
    figure: results,
    idle: { kind: "steps", delay: 800 },
    tag: "results",
    title: "Get your results",
    body: "The test lab's sample results and PDF come back to you, and to your agent if you said yes."
  }
]

const number = (i: number) => String(i + 1).padStart(2, "0")

// Six steps down the page, each a row: the step's text on the left, its Hairline figure (which answers the pointer) in
// a hairline frame on the right, the frames strung on one vein line through their centres. On a phone the rows stack,
// the text above its figure, and the line goes. The number is aria-hidden: the list numbers the steps already. The
// first step's text is the full setup widget, the prompt and the client chips, as in the hero. With no one pointing,
// each figure plays on its own (`idle`, Hairline.tsx): the on/off ones toggle, the progressive ones step through.
export const HowItWorks = () => (
  <section id={SECTIONS.howItWorks} aria-labelledby="howItWorks-title" className="border-vein border-t">
    <div className="mx-auto max-w-[1120px] px-4 py-16 sm:px-8 lg:py-28">
      <h2 id="howItWorks-title" className="font-medium text-3xl">
        How it works
      </h2>

      <ol data-steps className="mt-10 md:mt-6">
        {STEPS.map((step, i) => (
          <li
            key={step.tag}
            data-step={step.tag}
            className="grid gap-6 py-8 first:pt-0 last:pb-0 md:grid-cols-2 md:gap-x-12 md:py-0 lg:gap-x-24"
          >
            <div className="min-w-0 font-sans md:self-center">
              <p aria-hidden="true" className="m-0 font-mono text-arterial text-sm">
                {number(i)}
              </p>
              <h3 className="mt-3 font-medium text-2xl text-bone">{step.title}</h3>
              {step.tag !== "connect" ? (
                <p className="mt-3 mb-0 max-w-[32rem] text-ash text-base leading-normal">{step.body}</p>
              ) : (
                <div className="mt-4 min-w-0 max-w-[32rem]">{step.body}</div>
              )}
            </div>
            <div className="flex w-full flex-col items-center md:max-w-[26rem] md:justify-self-end">
              <span
                aria-hidden="true"
                className={`hidden min-h-10 w-px flex-1 bg-vein md:block ${i === 0 ? "invisible" : ""}`}
              />
              <div className="relative w-full border border-vein px-6 py-6">
                <Hairline figure={step.figure} idle={step.idle} />
              </div>
              <span
                aria-hidden="true"
                className={`hidden min-h-10 w-px flex-1 bg-vein md:block ${i === STEPS.length - 1 ? "invisible" : ""}`}
              />
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
)
