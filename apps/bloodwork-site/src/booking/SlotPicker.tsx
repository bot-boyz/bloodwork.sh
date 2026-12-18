// The appointment picker the quote page (`/q/$qid`) and the MCP App on find_slots share, laid out like ReUI's
// session-booking and appointment-planner blocks on shadcn's Base UI components: a framed card with a time-of-day
// toggle in its header; on the left a Calendar with only the days that have open times enabled, each showing its
// count, and the centers' map; on the right that day's agenda, each center by distance (numbered as on the map) with
// its open times in its own time zone; a footer with the chosen time and the button that commits it (`onPick`).
// Choosing a time is a draft until that button, so arrow keys and second thoughts cost nothing.
import { CheckCircle2Icon, ClockIcon } from "lucide-react"
import * as React from "react"
import { Button } from "@/mdxcn/ui/button"
import { Calendar, CalendarDayButton } from "@/mdxcn/ui/calendar"
import { RadioChip, RadioGroup } from "@/mdxcn/ui/radio-group"
import { ScrollArea } from "@/mdxcn/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/mdxcn/ui/toggle-group"
import { SiteMap } from "./SiteMap"
import type { PickerSite, PickerTime } from "./types"

export interface SlotPickerProps {
  readonly sites: ReadonlyArray<PickerSite>
  /** The booking_key of the time already chosen, if any. */
  readonly selectedKey?: string | undefined
  /** The footer's button: commits the drafted time. */
  readonly onPick: (site: PickerSite, time: PickerTime) => void
  readonly onDay?: ((day: string) => void) | undefined
  /** A MapLibre style URL in place of the Protomaps one built over `mapsBase`. */
  readonly mapStyleUrl?: string | undefined
  /** Where the tiles, glyphs and sprites are served, `/maps` on bloodwork.sh. */
  readonly mapsBase?: string | undefined
  /** A pick is being saved: the button waits until it settles. */
  readonly pending?: boolean | undefined
}

type Part = "any" | "morning" | "afternoon"

/** One format per zone and shape, built once. */
const formats = new Map<string, Intl.DateTimeFormat>()

const format = (timeZone: string, options: Intl.DateTimeFormatOptions) => {
  const key = `${timeZone}|${JSON.stringify(options)}`
  let found = formats.get(key)

  if (!found) {
    found = new Intl.DateTimeFormat("en-US", { ...options, timeZone })
    formats.set(key, found)
  }

  return found
}

/** `2026-11-24`: the time's day where the center is. */
const dayOf = (iso: string, timeZone: string) => {
  const parts = format(timeZone, { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso))
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ""

  return `${part("year")}-${part("month")}-${part("day")}`
}

const hourOf = (iso: string, timeZone: string) =>
  Number(format(timeZone, { hour: "numeric", hourCycle: "h23" }).format(new Date(iso)))

const clock = (iso: string, timeZone: string) =>
  format(timeZone, { hour: "numeric", minute: "2-digit" }).format(new Date(iso))

const zoneName = (iso: string, timeZone: string) =>
  format(timeZone, { timeZoneName: "short" })
    .formatToParts(new Date(iso))
    .find((p) => p.type === "timeZoneName")?.value ?? timeZone

/** A day key read at noon UTC, so its weekday and date are the key's whatever the viewer's zone. */
const dayLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  format("UTC", options).format(new Date(`${day}T12:00:00Z`))

/** The Calendar works in the viewer's local dates; a day key is the same calendar date there. */
const toDate = (day: string) => {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number)

  return new Date(y, m - 1, d)
}

const toKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`

const mapsLink = (site: PickerSite) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${site.name}, ${site.address.line1}, ${site.address.city}, ${site.address.state} ${site.address.zip}`
  )}`

const addressLine = (site: PickerSite) =>
  [site.address.line1, site.address.line2, `${site.address.city}, ${site.address.state} ${site.address.zip}`]
    .filter(Boolean)
    .join(", ")

const inPart = (part: Part, hour: number) => part === "any" || (part === "morning" ? hour < 12 : hour >= 12)

/** The viewer's zone, read after hydration so the server's render and the first client render match. */
const useViewerZone = () => {
  const [zone, setZone] = React.useState<string | undefined>(undefined)

  React.useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone), [])

  return zone
}

export function SlotPicker({ sites, selectedKey, onPick, onDay, mapStyleUrl, mapsBase, pending }: SlotPickerProps) {
  const ordered = React.useMemo(() => sites.toSorted((a, b) => a.distance_miles - b.distance_miles), [sites])

  const counts = React.useMemo(() => {
    const byDay = new Map<string, number>()

    for (const site of ordered) {
      for (const time of site.times) {
        const day = dayOf(time.start, site.timezone)
        byDay.set(day, (byDay.get(day) ?? 0) + 1)
      }
    }

    return byDay
  }, [ordered])

  const days = React.useMemo(() => [...counts.keys()].toSorted(), [counts])
  const [draft, setDraft] = React.useState<string | undefined>(undefined)
  const shownKey = draft ?? selectedKey

  const find = React.useCallback(
    (key: string | undefined) => {
      for (const site of ordered) {
        const time = site.times.find((t) => t.booking_key === key)

        if (time) return { site, time }
      }

      return undefined
    },
    [ordered]
  )

  const chosen = find(shownKey)

  const [day, setDay] = React.useState<string | undefined>(() => {
    const committed = find(selectedKey)

    return committed ? dayOf(committed.time.start, committed.site.timezone) : days[0]
  })

  const shownDay = day && counts.has(day) ? day : days[0]
  const [part, setPart] = React.useState<Part>("any")
  const [active, setActive] = React.useState<string | undefined>(undefined)
  const viewerZone = useViewerZone()
  const rows = React.useRef(new Map<string, HTMLLIElement>())

  const chooseDay = (next: string) => {
    setDay(next)
    onDay?.(next)
  }

  const showSite = (siteCode: string) => {
    setActive(siteCode)
    rows.current.get(siteCode)?.scrollIntoView({ behavior: "smooth", block: "nearest" })
  }

  if (ordered.length === 0 || !shownDay) {
    return (
      <p className="m-0 border border-vein bg-crypt p-4 text-ash">
        No open times at centers nearby. A wider search area may find some.
      </p>
    )
  }

  const numbered = ordered.map((site, index) => ({ site, number: index + 1 }))

  const agenda = numbered
    .map(({ site, number }) => ({
      site,
      number,
      times: site.times.filter(
        (t) => dayOf(t.start, site.timezone) === shownDay && inPart(part, hourOf(t.start, site.timezone))
      )
    }))
    .filter(({ times }) => times.length > 0)

  const openCount = agenda.reduce((sum, { times }) => sum + times.length, 0)
  const committed = chosen !== undefined && chosen.time.booking_key === selectedKey
  const dayName = dayLabel(shownDay, { weekday: "long", month: "long", day: "numeric" })

  return (
    <div
      className="flex flex-col border border-vein bg-void [--cell-radius:0px]"
      aria-busy={pending ? true : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vein px-4 py-3">
        <h2 className="m-0 text-base font-semibold">Pick a time</h2>
        <ToggleGroup
          aria-label="Time of day"
          value={[part]}
          onValueChange={(value) => {
            const next = value[0]

            if (next === "any" || next === "morning" || next === "afternoon") setPart(next)
          }}
          variant="outline"
          size="sm"
          spacing={0}
        >
          <ToggleGroupItem value="any" className="rounded-none px-3 font-mono text-xs">
            Any
          </ToggleGroupItem>
          <ToggleGroupItem value="morning" className="rounded-none px-3 font-mono text-xs">
            Morning
          </ToggleGroupItem>
          <ToggleGroupItem value="afternoon" className="rounded-none px-3 font-mono text-xs">
            Afternoon
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="grid md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 border-vein p-3 md:w-[19rem] md:border-r">
          <Calendar
            mode="single"
            required
            selected={toDate(shownDay)}
            onSelect={(date) => chooseDay(toKey(date))}
            defaultMonth={toDate(shownDay)}
            startMonth={toDate(days[0]!)}
            endMonth={toDate(days.at(-1)!)}
            disabled={(date) => !counts.has(toKey(date))}
            showOutsideDays={false}
            className="w-full bg-transparent p-0 [--cell-size:--spacing(10)]"
            classNames={{ root: "w-full" }}
            components={{
              DayButton: ({ children, modifiers, day: calendarDay, ...props }) => {
                const count = counts.get(toKey(calendarDay.date))

                const label = calendarDay.date.toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric"
                })

                return (
                  <CalendarDayButton
                    day={calendarDay}
                    modifiers={modifiers}
                    {...props}
                    className={`${props.className ?? ""} rounded-none`}
                    aria-label={`${label}, ${count ? `${count} open ${count === 1 ? "time" : "times"}` : "no open times"}`}
                  >
                    {children}
                    {count ? <span className="font-mono text-[10px] opacity-100!">{count}</span> : null}
                  </CalendarDayButton>
                )
              }
            }}
          />
          <SiteMap
            sites={numbered}
            active={active}
            selected={chosen?.site.site_code}
            onSelect={showSite}
            styleUrl={mapStyleUrl}
            mapsBase={mapsBase}
          />
        </div>

        <div className="flex min-w-0 flex-col border-t border-vein md:border-t-0">
          <div className="flex flex-col gap-0.5 px-4 pt-4 pb-3">
            <h3 className="m-0 text-base font-semibold">{dayName}</h3>
            <p className="m-0 font-mono text-xs text-ash">
              {openCount} open {openCount === 1 ? "time" : "times"} at {agenda.length}{" "}
              {agenda.length === 1 ? "center" : "centers"}
            </p>
          </div>

          <ScrollArea className="md:h-[34rem]">
            {agenda.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-ash">
                <ClockIcon aria-hidden="true" className="size-5" />
                No {part} times this day. Try another day or any time of day.
              </div>
            ) : (
              <RadioGroup
                aria-label={`Open times on ${dayName}`}
                value={shownKey ?? null}
                onValueChange={(key) => typeof key === "string" && setDraft(key)}
                disabled={pending}
                className="px-4 pb-4"
              >
                <ol className="m-0 flex list-none flex-col gap-3 p-0">
                  {agenda.map(({ site, number, times }) => {
                    const zone = zoneName(times[0]!.start, site.timezone)
                    const otherZone = viewerZone !== undefined && zoneName(times[0]!.start, viewerZone) !== zone
                    const highlighted = active === site.site_code || chosen?.site.site_code === site.site_code

                    return (
                      <li
                        key={site.site_code}
                        ref={(row) => {
                          if (row) rows.current.set(site.site_code, row)
                          else rows.current.delete(site.site_code)
                        }}
                        onPointerEnter={() => setActive(site.site_code)}
                        onPointerLeave={() =>
                          setActive((current) => (current === site.site_code ? undefined : current))
                        }
                        onFocus={() => setActive(site.site_code)}
                        data-active={highlighted || undefined}
                        className="flex flex-col gap-3 border border-vein bg-crypt p-3 transition-colors data-[active]:border-ash"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            data-active={highlighted || undefined}
                            className="flex size-7 shrink-0 items-center justify-center border border-vein font-mono text-sm data-[active]:border-arterial data-[active]:bg-arterial data-[active]:text-void"
                          >
                            {number}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <h4 className="m-0 text-sm leading-tight font-semibold">
                              <span className="sr-only">{number}. </span>
                              {site.name}
                            </h4>
                            <p className="m-0 text-sm text-ash">{addressLine(site)}</p>
                            <p className="m-0 flex flex-wrap gap-x-3 font-mono text-xs text-ash">
                              <span>{site.distance_miles} mi</span>
                              <a
                                href={mapsLink(site)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline underline-offset-2 hover:text-bone"
                              >
                                Open in Maps
                              </a>
                              {otherZone ? <span>Times in {zone}</span> : null}
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                          {times.map((time) => (
                            <RadioChip
                              key={time.booking_key}
                              value={time.booking_key}
                              aria-label={`${clock(time.start, site.timezone)} ${zone} at ${site.name}, ${site.address.line1}`}
                            >
                              {clock(time.start, site.timezone)}
                            </RadioChip>
                          ))}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </RadioGroup>
            )}
          </ScrollArea>
        </div>
      </div>

      <div
        aria-live="polite"
        className="sticky bottom-0 z-10 flex items-center justify-between gap-3 border-t border-vein bg-void px-4 py-3"
      >
        <p className="m-0 flex min-w-0 items-start gap-2 text-sm">
          <CheckCircle2Icon
            aria-hidden="true"
            className={committed ? "mt-0.5 size-4 shrink-0 text-arterial" : "mt-0.5 size-4 shrink-0 text-ash"}
          />
          {chosen ? (
            <span className="min-w-0">
              <span className="block font-semibold">
                {dayLabel(dayOf(chosen.time.start, chosen.site.timezone), {
                  weekday: "short",
                  month: "short",
                  day: "numeric"
                })}
                , {clock(chosen.time.start, chosen.site.timezone)} {zoneName(chosen.time.start, chosen.site.timezone)}
              </span>
              <span className="block truncate text-ash">
                {chosen.site.name}, {chosen.site.address.line1}
              </span>
            </span>
          ) : (
            <span className="text-ash">Choose a day and a time. Nothing is booked until the order is placed.</span>
          )}
        </p>
        {committed && !pending ? (
          <span className="shrink-0 font-mono text-xs tracking-wide text-arterial uppercase">Chosen</span>
        ) : (
          <Button
            className="shrink-0 rounded-none"
            disabled={pending || !chosen}
            onClick={() => chosen && onPick(chosen.site, chosen.time)}
          >
            {pending ? "Saving…" : "Choose this time"}
          </Button>
        )}
      </div>
    </div>
  )
}
