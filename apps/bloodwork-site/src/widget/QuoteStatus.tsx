// The quote-status view, on quote, handoff and get_order: the tests with their prices, the chosen time, whether the
// patient has consented and paid, and the quote's page. While the quote waits on the patient it reads
// `/q/<id>/state` every 5 s, and when consent or payment lands it tells the chat in the patient's voice (one
// `ui/message` each), so the agent picks the conversation back up without the patient typing.
import { CheckCircle2Icon, CircleDashedIcon } from "lucide-react"
import * as React from "react"
import { Button } from "@/mdxcn/ui/button"
import type { QuoteState } from "../quote/types"
import { openLink, ORIGIN, sendMessage } from "./bridge"

const POLL_MS = 5000

const money = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const MESSAGES = {
  consent: "I've given consent for my blood test",
  paid: "I've paid for my blood test"
} as const

type Event = keyof typeof MESSAGES

/**
 * Each message goes once per quote and event, across re-renders and reloads of this widget. Without storage in this
 * frame, the watcher's in-memory `seen` still keeps it to once per render.
 */
const said = {
  has: (id: string, event: Event) => {
    try {
      return sessionStorage.getItem(`bloodwork:said:${id}:${event}`) !== null
    } catch {
      return false
    }
  },
  mark: (id: string, event: Event) => {
    try {
      sessionStorage.setItem(`bloodwork:said:${id}:${event}`, "1")
    } catch {}
  }
}

const readState = async (id: string) => {
  const response = await fetch(`${ORIGIN}/q/${id}/state`, { cache: "no-store" })

  if (!response.ok) return undefined

  // SAFETY: `/q/<id>/state` answers a QuoteState whenever it answers 200 (apps/bloodwork's src/session.ts).
  return (await response.json()) as QuoteState
}

const waiting = (state: QuoteState) => !state.expired && state.order === null

/**
 * The quote's state, read now and then every 5 s while it waits on the patient. A step that lands while it's watched
 * (not one already done when it first read the quote, which the agent knows) is said once in the chat. Payment covers
 * consent: when both land between two reads, only the payment is said.
 */
const useWatchedQuote = (id: string) => {
  const [state, setState] = React.useState<QuoteState | undefined>(undefined)
  const [failed, setFailed] = React.useState(false)

  // oxlint-disable-next-line react-doctor/no-fetch-in-effect -- polls on a timer while the quote waits; an unmount stops it and drops nothing
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    let first: QuoteState | undefined
    const seen = new Set<Event>()

    const say = (event: Event) => {
      if (seen.has(event) || said.has(id, event)) return
      seen.add(event)
      said.mark(id, event)
      void sendMessage(MESSAGES[event]).catch(() => console.warn(`The host didn't take the ${event} message.`))
    }

    const poll = async () => {
      const next = await readState(id).catch(() => undefined)

      if (stopped) return

      if (!next) {
        if (!first) setFailed(true)
      } else {
        first ??= next
        setState(next)

        if (next.order !== null && first.order === null) {
          seen.add("consent")
          said.mark(id, "consent")
          say("paid")
        } else if (next.consent.given_at !== null && first.consent.given_at === null) {
          say("consent")
        }

        if (!waiting(next)) return
      }

      timer = setTimeout(() => void poll(), POLL_MS)
    }

    timer = setTimeout(() => void poll(), 0)

    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [id])

  return { state, failed }
}

const Step = ({ done, children }: { readonly done: boolean; readonly children: React.ReactNode }) => (
  <li className="flex items-center gap-2 text-sm" data-done={done || undefined}>
    {done ? (
      <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0 text-arterial" />
    ) : (
      <CircleDashedIcon aria-hidden="true" className="size-4 shrink-0 text-ash" />
    )}
    <span className={done ? undefined : "text-ash"}>{children}</span>
  </li>
)

export function QuoteStatus({ quoteId }: { readonly quoteId: string }) {
  const { state, failed } = useWatchedQuote(quoteId)
  const page = `${ORIGIN}/q/${quoteId}`

  if (!state) {
    return (
      <p className="m-0 border border-vein bg-crypt p-4 text-sm text-ash">
        {failed ? "This quote couldn't be loaded here. Its page has everything." : "Loading the quote…"}
      </p>
    )
  }

  const consented = state.consent.given_at !== null
  const paid = state.order !== null

  return (
    <section className="flex flex-col border border-vein bg-void" aria-label="Your blood test quote">
      <header className="flex items-center justify-between gap-3 border-b border-vein px-4 py-3">
        <h2 className="m-0 text-base font-semibold">
          {state.first_name ? `${state.first_name}'s blood test` : "Your blood test"}
        </h2>
        <span className="font-mono text-xs text-ash">{state.lab_name}</span>
      </header>

      <ul className="m-0 flex list-none flex-col gap-1 border-b border-vein p-4">
        {state.tests.map((test) => (
          <li key={test.name} className="flex justify-between gap-3 text-sm">
            <span>{test.name}</span>
            {test.card_cents !== null ? <span className="font-mono tabular-nums">{money(test.card_cents)}</span> : null}
          </li>
        ))}
        {state.fees.map((fee) => (
          <li key={fee.name} className="flex justify-between gap-3 text-sm text-ash">
            <span>{fee.name}</span>
            <span className="font-mono tabular-nums">{money(fee.card_cents)}</span>
          </li>
        ))}
        <li className="mt-1 flex justify-between gap-3 border-t border-vein pt-2 text-sm font-semibold">
          <span>{paid ? "Paid" : "Total by card"}</span>
          <span className="font-mono tabular-nums">
            {money(state.order ? state.order.amount_cents : state.price.card_cents)}
          </span>
        </li>
      </ul>

      <div className="flex flex-col gap-3 p-4">
        {state.slot ? (
          <p className="m-0 text-sm">
            <span className="block font-semibold">{state.slot.local}</span>
            <span className="block text-ash">
              {state.slot.site_name}, {state.slot.line1}, {state.slot.city}
            </span>
          </p>
        ) : (
          <p className="m-0 text-sm text-ash">No time chosen yet.</p>
        )}

        <ol className="m-0 flex list-none flex-col gap-1 p-0" aria-live="polite">
          <Step done={consented}>{consented ? "Consent given" : "Waiting for consent"}</Step>
          <Step done={paid}>{paid ? "Paid" : "Waiting for payment"}</Step>
        </ol>

        {state.expired ? <p className="m-0 text-sm text-arterial">This quote has expired.</p> : null}

        <Button variant="outline" className="self-start rounded-none" onClick={() => void openLink(page)}>
          Open the quote's page
        </Button>
      </div>
    </section>
  )
}
