import { SECTIONS } from "../content"
import { Graph, GraphBody } from "../mdxcn/ui/graph-frame"

const WAYS = [
  {
    title: "x402",
    lead: "Pay with x402",
    body: "Your agent pays $0.01 in testnet USDC from an x402 wallet.",
    link: { href: "https://x402.org", label: "x402.org" }
  },
  {
    title: "MPP",
    lead: "Or over MPP.",
    body: "Or it pays $0.01 in testnet stablecoin over the Machine Payments Protocol, in the same call.",
    link: { href: "https://mpp.dev", label: "mpp.dev" }
  },
  {
    title: "Stripe Checkout",
    lead: "Paid by you.",
    body: "You or your agent can pay on a Stripe Checkout page with the test card 4242 4242 4242 4242.",
    link: { href: "https://stripe.com/payments/checkout", label: "stripe.com" }
  }
] as const

/** The ways to pay. Each way's lead is visual (hidden from agents) and its body repeats it, so agents read the body. */
export const Pay = () => (
  <section id={SECTIONS.pay} aria-labelledby="pay-title" className="border-vein border-t">
    <div className="mx-auto max-w-[1440px] px-4 py-20 sm:px-8 lg:py-28">
      <h2 id="pay-title" className="m-0 font-medium text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
        Pay how your agent pays
      </h2>
      <p className="mt-6 mb-0 max-w-[36rem] text-bone/85">Your agent can pay on its own, or hand the bill to you.</p>
      <ul className="mt-12 mb-0 grid list-none gap-8 p-0 md:grid-cols-3 md:gap-6">
        {WAYS.map((way) => (
          <li key={way.title} className="flex">
            <Graph title={way.title} className="flex flex-col">
              <GraphBody className="flex flex-1 flex-col gap-3">
                <p aria-hidden="true" className="m-0 font-sans text-bone text-lg">
                  {way.lead}
                </p>
                <p className="m-0 font-sans text-base text-bone/80 leading-normal">{way.body}</p>
                <a href={way.link.href} className="mt-auto pt-2 text-arterial hover:text-bone">
                  {way.link.label} →
                </a>
              </GraphBody>
            </Graph>
          </li>
        ))}
      </ul>
    </div>
  </section>
)
