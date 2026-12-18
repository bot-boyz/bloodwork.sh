// The appointment as an iCalendar invite (RFC 5545 with iTIP's REQUEST and CANCEL), attached to the patient's emails
// so their mail app offers it, or adds it, to their calendar. Junction texts the patient about appointments but sends
// no email, so these are the only invites. One event per appointment (UID from Junction's appointment id); each email
// sends a higher SEQUENCE, so a moved time updates the event and a cancellation removes it.
import type { Appointment } from "./orderStore.ts"

/** Junction's PSC slots are 20 minutes; appointments stored before `end` was kept use it. */
const SLOT_MS = 20 * 60 * 1000

const utc = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replaceAll(/[-:]/g, "")
    .replace(/\.\d{3}/, "")

const text = (value: string) =>
  value.replaceAll("\\", "\\\\").replaceAll(";", "\\;").replaceAll(",", "\\,").replaceAll(/\r?\n/g, "\\n")

const encoder = new TextEncoder()

/**
 * Lines longer than 75 octets continue on the next line after a space (RFC 5545 §3.1); a continuation's leading space
 * counts toward its 75.
 */
const fold = (line: string) => {
  const parts: Array<string> = []
  let part = ""
  let octets = 0

  for (const char of line) {
    const size = encoder.encode(char).length

    if (octets + size > (parts.length === 0 ? 75 : 74)) {
      parts.push(part)
      part = ""
      octets = 0
    }

    part += char
    octets += size
  }

  return [...parts, part].join("\r\n ")
}

export interface Invite {
  readonly method: "REQUEST" | "CANCEL"
  readonly appointment: Appointment
  readonly lab: string
  readonly organizer: string
  readonly attendee: { readonly name: string; readonly email: string }
  readonly description: string
}

/**
 * The `invite.ics` attachment for `invite`, stamped `now`. Its SEQUENCE is `now` in seconds since the epoch: every
 * email's is higher than the last one's, with nothing stored.
 */
export const inviteAttachment = (invite: Invite, now: number) => {
  const { appointment: a } = invite
  const start = Date.parse(a.start)
  const end = a.end ? Date.parse(a.end) : start + SLOT_MS
  const address = [a.site_name, a.address.line1, a.address.line2, a.address.city, `${a.address.state} ${a.address.zip}`]
  const cancel = invite.method === "CANCEL"

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//bloodwork.sh//appointments//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${invite.method}`,
    "BEGIN:VEVENT",
    `UID:${a.id}@bloodwork.sh`,
    `DTSTAMP:${utc(now)}`,
    `SEQUENCE:${Math.floor(now / 1000)}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(end)}`,
    `SUMMARY:${text(`Blood draw at ${invite.lab}`)}`,
    `LOCATION:${text(address.filter(Boolean).join(", "))}`,
    `DESCRIPTION:${text(invite.description)}`,
    `ORGANIZER;CN=bloodwork.sh:mailto:${invite.organizer}`,
    `ATTENDEE;CN=${text(invite.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=${cancel ? "DECLINED" : "ACCEPTED"};RSVP=FALSE:mailto:${invite.attendee.email}`,
    `STATUS:${cancel ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR"
  ]

  return {
    filename: "invite.ics",
    type: `text/calendar; method=${invite.method}; charset=UTF-8`,
    content: `${lines.map(fold).join("\r\n")}\r\n`
  }
}
