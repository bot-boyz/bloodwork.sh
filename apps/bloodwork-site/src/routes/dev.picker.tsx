import "../globals.css"
import { createFileRoute, notFound } from "@tanstack/react-router"
import * as React from "react"
import { SlotPicker } from "../booking/SlotPicker"
import type { PickerSite, PickerTime } from "../booking/types"

// A fixture for designing the appointment picker: five Labcorp centers near 78745 and a week of open times. Not a
// public page (pages.ts doesn't list it) and noindex.

const CENTERS = [
  ["AUS-JC", "Labcorp", "4207 James Casey St", "Suite 101", "Austin", "78745", 1.2, 30.2236, -97.7859],
  ["AUS-SC", "Labcorp at Walgreens", "2501 S Congress Ave", null, "Austin", "78704", 2.4, 30.2381, -97.7517],
  ["AUS-BR", "Labcorp", "6800 Westgate Blvd", "Suite 104", "Austin", "78745", 2.9, 30.2049, -97.8048],
  ["AUS-MP", "Labcorp", "1301 W 38th St", "Suite 300", "Austin", "78705", 6.8, 30.3055, -97.7445],
  ["AUS-SL", "Labcorp", "9600 S IH 35", "Building D", "Austin", "78748", 5.1, 30.1638, -97.7913]
] as const

/** Open times from the next weekday on, 7:00 to 16:30 local, with some taken, the same on every render. */
const timesFor = (index: number): ReadonlyArray<PickerTime> => {
  const times: Array<PickerTime> = []
  const first = new Date("2026-11-23T00:00:00-06:00")

  for (let day = 0; day < 7; day++) {
    const date = new Date(first.getTime() + day * 86_400_000)
    const weekday = date.getUTCDay()

    if (weekday === 0 || (weekday === 6 && index % 2 === 1)) continue

    for (let slot = 0; slot < 20; slot++) {
      if ((slot * 7 + day * 3 + index * 5) % 4 === 0) continue

      if (weekday === 6 && slot > 9) continue

      const minutes = 7 * 60 + slot * 30
      const start = new Date(date.getTime() + minutes * 60_000).toISOString()
      times.push({ booking_key: `${CENTERS[index]![0]}-${start}`, start })
    }
  }

  return times
}

const SITES: ReadonlyArray<PickerSite> = CENTERS.map(([code, name, line1, line2, city, zip, miles, lat, lng], i) => ({
  lab: "labcorp",
  site_code: code,
  name,
  address: { line1, line2, city, state: "TX", zip },
  distance_miles: miles,
  timezone: "America/Chicago",
  lat,
  lng,
  times: timesFor(i)
}))

function PickerFixture() {
  const [selected, setSelected] = React.useState<string | undefined>(undefined)
  const [pending, setPending] = React.useState(false)
  const [log, setLog] = React.useState<Array<string>>([])

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-sm text-ash">dev · picker fixture</span>
        <h1 className="m-0 text-3xl font-semibold">Pick a time</h1>
      </header>
      <SlotPicker
        sites={SITES}
        selectedKey={selected}
        pending={pending}
        onDay={(day) => setLog((l) => [`day ${day}`, ...l].slice(0, 6))}
        onPick={(site, time) => {
          setPending(true)
          setLog((l) => [`pick ${site.site_code} ${time.start}`, ...l].slice(0, 6))
          setTimeout(() => {
            setSelected(time.booking_key)
            setPending(false)
          }, 400)
        }}
      />
      <pre className="m-0 font-mono text-xs text-ash" data-testid="picker-log">
        {log.join("\n")}
      </pre>
    </main>
  )
}

export const Route = createFileRoute("/dev/picker")({
  // Only under `alchemy dev`: a production build answers its 404.
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound()
  },
  head: () => ({ meta: [{ title: "Picker fixture · bloodwork.sh" }, { name: "robots", content: "noindex" }] }),
  component: PickerFixture
})
