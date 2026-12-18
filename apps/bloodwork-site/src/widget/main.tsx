// bloodwork.sh's MCP App: one page, built into one HTML file (vite.widget.config.ts) that apps/bloodwork's MCP server
// serves as its `ui://` resource. It shows the result of the tool it's attached to: find_slots gets the slot picker
// (src/booking/SlotPicker.tsx), quote, handoff and get_order the quote-status card (QuoteStatus.tsx).
import "./widget.css"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { SlotPicker } from "../booking/SlotPicker"
import type { PickerSite, PickerTime } from "../booking/types"
import { QuoteStatus } from "./QuoteStatus"
import { callTool, connect, notifySize, openLink, ORIGIN, sendMessage, useToolInput, useToolResult } from "./bridge"

/** find_slots' answer, as far as the picker reads it (apps/bloodwork's `SlotsResult`). */
type Slots = {
  readonly zip: string
  readonly radius_miles: number
  readonly labs: ReadonlyArray<{
    readonly lab: string
    readonly lab_name: string
    readonly sites: ReadonlyArray<PickerSite>
  }>
}

const sitesOf = (slots: Slots) => slots.labs.flatMap(({ lab, sites }) => sites.map((site) => ({ ...site, lab })))

/** The day's times from a find_slots call with `date`, merged into the sites already shown. */
const mergeDay = <S extends PickerSite>(sites: ReadonlyArray<S>, fresh: ReadonlyArray<PickerSite>) =>
  sites.map((site) => {
    const more = fresh.find((f) => f.site_code === site.site_code && f.lab === site.lab)?.times ?? []
    const keys = new Set(site.times.map((t) => t.booking_key))

    return {
      ...site,
      times: [...site.times, ...more.filter((t) => !keys.has(t.booking_key))].toSorted((a, b) =>
        a.start.localeCompare(b.start)
      )
    }
  })

/** The arguments of the tools the widget is attached to, as far as it reads them. */
type Args = {
  readonly zip?: string
  readonly radius_miles?: number
  readonly lab?: string
  readonly times_per_site?: number
  readonly quote_id?: string
}

/**
 * The answer of the tool the widget shows: find_slots' (`labs`), quote's and get_order's (`quote_id`) or handoff's
 * (`url`, the quote's page).
 */
type Answer = Partial<Slots> & { readonly quote_id?: string; readonly url?: string }

/** The pick, as the patient would say it; a center's name already says its lab. */
const pickMessage = (site: PickerSite, time: PickerTime) =>
  `I'll take ${time.local ?? new Date(time.start).toUTCString()} at ${site.name}, ${site.address.line1}, ${site.address.city} (lab ${site.lab}, site_code ${site.site_code}, booking_key ${time.booking_key}).`

function Picker({ slots }: { readonly slots: Slots }) {
  const input = useToolInput<Args>()
  const [sites, setSites] = React.useState(() => sitesOf(slots))
  const [chosen, setChosen] = React.useState<string | undefined>(undefined)
  const [pending, setPending] = React.useState(false)
  const loaded = React.useRef(new Set<string>())

  const onDay = (day: string) => {
    if (loaded.current.has(day)) return
    loaded.current.add(day)
    const args = { zip: slots.zip, radius_miles: slots.radius_miles, ...input, date: day }

    void callTool<Slots>("find_slots", args)
      .then((result) => {
        if (!result.isError && result.structuredContent) {
          const fresh = sitesOf(result.structuredContent)
          setSites((current) => mergeDay(current, fresh))
        }
      })
      .catch(() => loaded.current.delete(day))
  }

  const onPick = (site: PickerSite, time: PickerTime) => {
    setPending(true)
    void sendMessage(pickMessage(site, time))
      .then(() => setChosen(time.booking_key))
      .catch(() => console.warn("The host didn't take the pick."))
      .finally(() => setPending(false))
  }

  return (
    <SlotPicker
      sites={sites}
      selectedKey={chosen}
      onPick={onPick}
      onDay={onDay}
      mapsBase={`${ORIGIN}/maps`}
      pending={pending}
    />
  )
}

/** The quote an answer is about: quote and get_order answer `quote_id`, handoff its page's `url` (`/q/<id>`). */
const quoteIdOf = (answer: Answer | undefined, input: Args | undefined) =>
  answer?.quote_id ?? (answer?.url ? /\/q\/([^/?#]+)/.exec(answer.url)?.[1] : undefined) ?? input?.quote_id

/** find_slots' answer: per-lab sites, and no quote (a quote's answer has `labs` too, its price at each lab). */
const isSlots = (answer: Answer | undefined): answer is Slots =>
  answer?.quote_id === undefined && answer?.url === undefined && Array.isArray(answer?.labs)

function App() {
  const result = useToolResult<Answer>()
  const input = useToolInput<Args>()

  if (!result || result.isError) return null
  const content = result.structuredContent

  if (isSlots(content)) return <Picker key={JSON.stringify(input ?? {})} slots={content} />
  const quoteId = quoteIdOf(content, input)

  return quoteId ? <QuoteStatus key={quoteId} quoteId={quoteId} /> : null
}

// Links leave through the host: a sandboxed frame can't open a tab itself.
document.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null

  if (!(link instanceof HTMLAnchorElement) || !/^https?:/.test(link.href)) return
  event.preventDefault()
  void openLink(link.href)
})

new ResizeObserver(() => notifySize(document.documentElement.scrollHeight)).observe(document.body)

createRoot(document.getElementById("root")!).render(<App />)

void connect()
