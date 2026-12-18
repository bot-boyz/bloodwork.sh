// The quote's page (routes/q.$qid.tsx): the tests with what each measures and costs, the lab, the time (the shared
// picker, src/booking/), consent, and card payment; once paid, the order's progress. The state comes from the Worker
// (apps/bloodwork's src/session.ts) and stays current through `useQuote`.
import { useEffect, useState } from "react"
import { Button } from "@/mdxcn/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/mdxcn/ui/card"
import { SlotPicker } from "../booking/SlotPicker"
import type { PickerSite } from "../booking/types"
import { Sandbox } from "../components/Sandbox"
import { Checkout } from "./Checkout"
import type { QuotePage as Page, QuoteState } from "./types"
import { useQuote } from "./useQuote"

export const money = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

type Act = ReturnType<typeof useQuote>["act"]

const Notice = ({ children, tone = "warn" }: { children: React.ReactNode; tone?: "warn" | "ok" }) => (
  <p
    role={tone === "warn" ? "alert" : "status"}
    className={`m-0 border-l-2 px-4 py-3 text-sm ${tone === "warn" ? "border-plasma bg-oxblood/40 text-bone" : "border-arterial bg-crypt text-bone"}`}
  >
    {children}
  </p>
)

/** Each test with its code, its share of the price and what it reports, then the fees, then the total. */
const Breakdown = ({ state, act, editable }: { state: QuoteState; act?: Act; editable: boolean }) => {
  const [open, setOpen] = useState<string | null>(null)

  return (
    <div className="flex flex-col">
      <ul className="m-0 flex list-none flex-col p-0">
        {state.tests.map((test) => (
          <li key={test.name} className="border-vein border-b py-3 first:pt-0">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="m-0 font-medium">{test.name}</p>
                <p className="m-0 font-mono text-ash text-xs">
                  {state.lab_name}
                  {test.code ? ` ${test.code}` : ""}
                  {test.results.length > 1 ? ` · ${test.results.length} results` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {test.card_cents !== null ? (
                  <span className="font-mono tabular-nums">{money(test.card_cents)}</span>
                ) : null}
                {editable && act && state.tests.length > 1 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${test.name}`}
                    onClick={() => void act("tests/remove", { name: test.name })}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>
            {test.results.length > 0 ? (
              <details
                className="mt-2 text-sm"
                open={open === test.name}
                onToggle={(e) => setOpen(e.currentTarget.open ? test.name : null)}
              >
                <summary className="cursor-pointer text-ash hover:text-bone">What it measures</summary>
                <ul className="m-0 mt-2 grid list-none gap-x-6 gap-y-1 p-0 text-ash sm:grid-cols-2">
                  {test.results.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
      {state.fees.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 border-vein border-b p-0 py-3 text-ash text-sm">
          {state.fees.map((fee) => (
            <li key={fee.name} className="flex justify-between gap-4">
              <span>{fee.name}</span>
              <span className="font-mono tabular-nums">{money(fee.card_cents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="m-0 flex items-baseline justify-between gap-4 pt-3">
        <span className="font-medium">{state.order ? "Paid" : "Total by card"}</span>
        <span className="font-mono font-semibold text-xl tabular-nums">
          {money(state.order ? state.order.amount_cents : state.price.card_cents)}
        </span>
      </p>
    </div>
  )
}

const TestsCard = ({ state, act }: { state: QuoteState; act: Act }) => (
  <Card>
    <CardHeader>
      <CardTitle>Tests</CardTitle>
      <CardDescription>The price covers the tests, the physician who signs the order, and the draw.</CardDescription>
    </CardHeader>
    <CardContent>
      <Breakdown state={state} act={act} editable={!state.consent.given_at} />
      <p id="add-test" className="m-0 text-ash text-sm">
        Want to add a test? Ask your agent to update this quote.
      </p>
      {state.fasting ? (
        <Notice>
          <strong>Fast before your draw.</strong> Water only for 8 to 12 hours beforehand.
        </Notice>
      ) : null}
    </CardContent>
  </Card>
)

const LabCard = ({ state, act }: { state: QuoteState; act: Act }) => (
  <Card>
    <CardHeader>
      <CardTitle>Lab</CardTitle>
      <CardDescription>
        {money(state.price.wallet_cents)} if your agent pays from its wallet instead of your card.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {state.labs.map((lab) => (
          <li key={lab.lab} className="flex items-center justify-between gap-4">
            <span>
              {lab.name} <span className="font-mono text-ash tabular-nums">{money(lab.card_cents)}</span>
              {lab.nearby_slot ? null : (
                <span className="text-ash text-sm"> · no open times within {state.radius_miles} miles</span>
              )}
            </span>
            {lab.lab === state.lab ? (
              <span className="font-mono text-arterial text-sm">Chosen</span>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={Boolean(state.consent.given_at)}
                onClick={() => void act("lab", { lab: lab.lab })}
              >
                Switch to {lab.name}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {state.missing_labs.length > 0 ? (
        <p className="m-0 text-ash text-sm">{state.missing_labs.join(" and ")} doesn't run every one of these tests.</p>
      ) : null}
    </CardContent>
  </Card>
)

type Sites = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; sites: Array<PickerSite> }

const SITES_FAILED: Sites = { status: "error", message: "We couldn't load open times just now." }

/** The open times at the quote's lab (`/q/<id>/sites`, read from Junction, so not part of the first render). */
const readSites = async (id: string): Promise<Sites> => {
  try {
    const response = await fetch(`/q/${id}/sites`, { cache: "no-store" })

    if (!response.ok) return SITES_FAILED

    // SAFETY: `/q/<id>/sites` answers find_slots' sites for the quote's lab when it answers 200 (src/session.ts).
    const body = (await response.json()) as { sites: Array<PickerSite> }

    return { status: "ok", sites: body.sites }
  } catch {
    return SITES_FAILED
  }
}

const TimeCard = ({ state, act, pending }: { state: QuoteState; act: Act; pending: boolean }) => {
  const [sites, setSites] = useState<Sites>({ status: "loading" })

  // oxlint-disable-next-line react-doctor/no-fetch-in-effect -- one read per lab, and an unmount ignores it
  useEffect(() => {
    let live = true
    setSites({ status: "loading" })

    void readSites(state.id).then((next) => live && setSites(next))

    return () => {
      live = false
    }
  }, [state.id, state.lab])

  return (
    <Card id="time">
      <CardHeader>
        <CardTitle>Time</CardTitle>
        <CardDescription>
          {state.slot ? (
            <>
              Your time: <strong className="text-bone">{state.slot.local}</strong> at {state.slot.site_name},{" "}
              {state.slot.line1}, {state.slot.city}. Nothing is booked until the order is placed.
            </>
          ) : (
            `${state.lab_name} centers within ${state.radius_miles} miles of ${state.zip}. Nothing is booked until the order is placed.`
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sites.status === "loading" ? <p className="m-0 text-ash text-sm">Loading open times…</p> : null}
        {sites.status === "error" ? <Notice>{sites.message} Reload the page to try again.</Notice> : null}
        {sites.status === "ok" && sites.sites.length === 0 ? (
          <Notice>
            {state.lab_name} has no open times within {state.radius_miles} miles of {state.zip}. Try the other lab, or
            ask your agent to search a wider area.
          </Notice>
        ) : null}
        {sites.status === "ok" && sites.sites.length > 0 ? (
          <SlotPicker
            sites={sites.sites}
            selectedKey={state.slot?.booking_key}
            pending={pending}
            mapsBase="/maps"
            onPick={(site, time) => void act("slot", { site_code: site.site_code, booking_key: time.booking_key })}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

const Check = ({
  name,
  children,
  defaultChecked
}: {
  name: string
  children: React.ReactNode
  defaultChecked?: boolean
}) => (
  <label className="flex items-start gap-3 text-sm leading-relaxed">
    <input
      type="checkbox"
      name={name}
      required={name !== "results"}
      defaultChecked={defaultChecked}
      className="mt-1 size-4 shrink-0 accent-arterial"
    />
    <span>{children}</span>
  </label>
)

const Field = ({ label, ...props }: { label: string } & React.ComponentProps<"input">) => (
  <label className="flex flex-1 flex-col gap-1 text-sm">
    <span className="text-ash">{label}</span>
    <input
      {...props}
      className="h-10 border border-vein bg-void px-3 text-bone outline-none focus-visible:border-arterial"
    />
  </label>
)

const ConsentCard = ({ state, act, pending }: { state: QuoteState; act: Act; pending: boolean }) => {
  const given = state.consent.given_at

  return (
    <Card id="consent">
      <CardHeader>
        <CardTitle>Consent</CardTitle>
      </CardHeader>
      <CardContent>
        {given ? (
          <>
            <p id="consent-status" className="m-0 text-arterial">
              You gave consent on {new Date(given).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
              .
            </p>
            <p className="m-0 text-sm">
              {state.consent.results_opt_in ? "Your agent can see your results." : "Your agent can't see your results."}{" "}
              We email you when they're ready either way.
            </p>
          </>
        ) : state.consent.can_give ? (
          // oxlint-disable-next-line react-doctor/no-prevent-default -- a form action resets the form, so a refused consent would clear the address typed; the edit answers JSON, and the page needs JS for Stripe anyway
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              const fields: Record<string, string> = {}

              for (const [name, value] of form) if (typeof value === "string") fields[name] = value
              void act("consent", fields)
            }}
          >
            {state.consent.needs_address ? (
              <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
                <legend className="mb-2 font-medium">
                  Your address <span className="font-normal text-ash text-sm">(the lab order needs it)</span>
                </legend>
                <Field label="Street address" name="line1" autoComplete="address-line1" required />
                <Field label="Apartment, suite (optional)" name="line2" autoComplete="address-line2" />
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Field label="City" name="city" autoComplete="address-level2" required />
                  <Field
                    label="State"
                    name="state"
                    autoComplete="address-level1"
                    required
                    maxLength={2}
                    pattern="[A-Za-z]{2}"
                    placeholder="TX"
                  />
                  <Field
                    label="ZIP"
                    name="zip"
                    autoComplete="postal-code"
                    required
                    inputMode="numeric"
                    pattern="\d{5}"
                  />
                </div>
              </fieldset>
            ) : null}
            <p className="m-0 border border-vein px-4 py-3 text-ash text-sm">
              Sandbox: use made-up details. The order goes to Junction's test lab, and the three consents below stand in
              for the documents a live service would link: Junction's HIPAA authorization, its physician network's
              telehealth consent, and the terms of use.
            </p>
            <Check name="hipaa-authorization">
              I sign Junction's HIPAA authorization, so Junction, our lab partner, can release my lab order and results
              to bloodwork.sh to send to me.
            </Check>
            <Check name="telehealth-informed-consent">
              I agree to the telehealth consent of Junction and its physician network, Openloop Healthcare Partners: an
              independent physician reviews and signs my lab order.
            </Check>
            <Check name="terms-of-use">I agree to the bloodwork.sh terms of use.</Check>
            <Check name="results" defaultChecked={state.consent.results_default}>
              Let my agent see my results. <span className="text-ash">We email you when they're ready either way.</span>
            </Check>
            <Button type="submit" size="lg" disabled={pending} className="self-start">
              Give consent
            </Button>
          </form>
        ) : (
          <p className="m-0">
            To give consent, open the link we emailed to {state.email_masked}. It proves this order is yours. This page
            updates on its own once you have.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

const PaymentCard = ({ state }: { state: QuoteState }) => (
  <Card id="payment">
    <CardHeader>
      <CardTitle>Payment</CardTitle>
    </CardHeader>
    <CardContent>
      {state.consent.given_at ? (
        <>
          <p className="m-0">
            Pay {money(state.price.card_cents)} by card. Your receipt lists each test with its price.
          </p>
          <Checkout quoteId={state.id} publishableKey={state.stripe_key} />
        </>
      ) : (
        <p className="m-0">
          Once you've given consent, you can pay {money(state.price.card_cents)} here by card. Your agent can also pay
          from its wallet, for {money(state.price.wallet_cents)}.
        </p>
      )}
    </CardContent>
  </Card>
)

const DOT = { done: "bg-arterial", current: "border border-arterial bg-transparent", upcoming: "bg-vein" } as const

const STEP_LABELS = {
  paid: "Paid",
  ordered: "Ordered with the lab",
  booked: "Draw booked",
  drawn: "Sample at the lab",
  results: "Results ready"
} as const

const PaidView = ({ state, act, pending }: { state: QuoteState; act: Act; pending: boolean }) => {
  const order = state.order!
  const a = order.appointment

  const sentBack =
    order.rail === "card" ? "We refunded your card." : "We're sending the payment back to your agent's wallet."

  const detail = (() => {
    switch (order.status) {
      case "booked":
        return a?.cancelled
          ? `${state.lab_name} cancelled your appointment on ${a.local}. Your order stands: ask your agent to book another time, or reply to our email.`
          : `Your draw is booked for ${a?.local} at ${a?.site_name ?? state.lab_name}, ${a?.line1}, ${a?.city}.${a?.code ? ` Your code at the front desk: ${a.code}.` : ""} We emailed your requisition to ${state.email_masked}. Your agent can move it to another time.`
      case "drawn":
        return `Your sample is at ${state.lab_name}. We'll email you when your results are ready.`
      case "resulted":
        return `Your results are in. We emailed a link to the lab's report to ${state.email_masked}.`
      case "cancelled":
        return `This order is cancelled. ${sentBack}`
      case "failed":
        return `We couldn't place this order with ${state.lab_name}. ${sentBack}`
      default:
        return `We're placing your order with ${state.lab_name} and booking ${state.slot ? state.slot.local : "your draw"}. Once it's booked, we'll email ${state.email_masked} the time, the address and your requisition.`
    }
  })()

  return (
    <>
      <Card id="payment">
        <CardHeader>
          <CardTitle>
            <span id="payment-status" className="text-arterial">
              Paid {money(order.amount_cents)} {order.rail === "card" ? "by card" : "from your agent's wallet"}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="m-0">{detail}</p>
          {order.steps.length > 1 ? (
            <ol className="m-0 flex list-none flex-col gap-0 p-0" aria-label="Progress">
              {order.steps.map((step) => (
                <li key={step.key} className="flex items-center gap-3 py-1.5">
                  <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${DOT[step.state]}`} />
                  <span className={step.state === "upcoming" ? "text-ash" : "text-bone"}>{STEP_LABELS[step.key]}</span>
                  {step.at ? (
                    <span className="ml-auto font-mono text-ash text-xs">
                      {new Date(step.at).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit"
                      })}
                    </span>
                  ) : step.state === "current" ? (
                    <span className="ml-auto font-mono text-ash text-xs">in progress</span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
          <p id="close-tab" className="m-0 text-ash text-sm">
            You can close this tab now. We'll email you at each step, and your agent can check on the order any time.
          </p>
          {["paid", "ordered", "booked", "drawn"].includes(order.status) ? (
            <div className="flex flex-wrap items-center gap-3 border border-vein border-dashed p-3 text-sm">
              <span className="text-ash">Sandbox: Junction's test lab doesn't move orders on its own.</span>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => void act("simulate")}>
                Simulate lab progress
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Tests</CardTitle>
        </CardHeader>
        <CardContent>
          <Breakdown state={state} editable={false} />
        </CardContent>
      </Card>
    </>
  )
}

export const QuotePage = ({ page }: { page: Page }) => {
  const { state, error, pending, act } = useQuote(page.state, page.token)
  const notice = error ?? page.notice

  return (
    <div className="min-h-dvh bg-void font-sans text-bone">
      <Sandbox />
      <header className="border-vein border-b">
        <div className="mx-auto flex h-14 max-w-3xl items-center px-4">
          <a href="/" aria-label="bloodwork.sh home">
            <img src="/brand/wordmark.svg" alt="" width={165} height={20} className="block h-5 w-auto" />
          </a>
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8">
        <h1 className="m-0 font-semibold text-3xl leading-tight">Your blood test at {state.lab_name}</h1>
        {state.expired ? (
          <p className="m-0 text-ash">
            This quote has expired: prices hold for 24 hours. Ask your agent for a new quote.
          </p>
        ) : (
          <>
            {state.order ? null : (
              <p className="m-0 text-ash">
                Your agent set this up for {state.first_name}. Check the tests and pick a time, then give consent.
                Nothing is ordered until you do.
              </p>
            )}
            {notice ? <Notice>{notice}</Notice> : null}
            {state.order ? (
              <PaidView state={state} act={act} pending={pending !== null} />
            ) : (
              <>
                <TestsCard state={state} act={act} />
                <LabCard state={state} act={act} />
                <TimeCard state={state} act={act} pending={pending === "slot"} />
                <ConsentCard state={state} act={act} pending={pending === "consent"} />
                <PaymentCard state={state} />
              </>
            )}
          </>
        )}
        <p className="m-0 text-ash text-sm">
          Questions? <a href="mailto:hello@bloodwork.sh">hello@bloodwork.sh</a>
        </p>
      </main>
    </div>
  )
}
