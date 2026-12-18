// The picker's input: a patient service center with its open times, as find_slots answers it (apps/bloodwork's
// `Site` in src/catalog.ts, its address `SiteAddress` and each time `OpenTime`). Only the fields the picker reads are
// required, so the quote page and the MCP App can hand it find_slots' sites as they are.

export interface PickerAddress {
  readonly line1: string
  readonly line2: string | null
  readonly city: string
  readonly state: string
  readonly zip: string
}

export interface PickerTime {
  /** The time's key, for quote's `slot`. */
  readonly booking_key: string
  /** ISO 8601 in UTC. */
  readonly start: string
  /** Readable, in the site's own time zone, e.g. "Mon, Nov 16, 2026, 7:00 AM PST". */
  readonly local?: string
}

export interface PickerSite {
  readonly lab?: string
  readonly site_code: string
  readonly name: string
  readonly address: PickerAddress
  readonly distance_miles: number
  /** IANA zone, e.g. "America/Chicago". */
  readonly timezone: string
  readonly lat: number
  readonly lng: number
  /** Soonest first. */
  readonly times: ReadonlyArray<PickerTime>
}
