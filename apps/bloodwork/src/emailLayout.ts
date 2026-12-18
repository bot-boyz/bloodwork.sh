// The patient emails' shell and blocks, in bloodwork.sh's dark palette (void, bone, arterial): a monospace wordmark,
// the body in mdxcn's dashed frame with `+` corners, and blocks for what a person looks up later (an order summary,
// the appointment, a check-in code, a prompt for their agent). Mail clients get table layout and inline styles; the
// <style> block adds only phone padding. Fonts are named, never loaded: IBM Plex where it's installed, then the
// system's. Each block renders twice, as HTML and as plain text. It imports nothing from the Worker, so a script can
// render it.
//
// Nothing styles the page itself (no color-scheme, no html/body background, no bare element rules): a reply quotes
// this HTML into the compose window, and iOS Mail applied `:root { color-scheme: dark }` to the whole compose sheet.
// The dark palette lives in a rounded card on the client's own background; on phones the card runs edge to edge, its
// margins cleared by classes on our own elements (a quoted reply keeps the <style> but not our <body>, so the compose
// sheet is untouched).

import { ORIGIN } from "bloodwork-site/src/content.ts"

/** One piece of an email, in both versions. */
export interface Block {
  readonly html: string
  readonly text: string
}

export interface EmailContent {
  /** What happened, in one line: the email's first line and its inbox preview. */
  readonly heading: string
  /** Paragraphs and blocks, in order. */
  readonly body: ReadonlyArray<string | Block>
  /** Smaller print under a rule. */
  readonly after?: ReadonlyArray<string>
}

const ORDERS = `${ORIGIN}/orders`

const C = {
  void: "#0a0606",
  crypt: "#140e0e",
  vein: "#2d2424",
  frame: "#4a3b3b",
  ash: "#998f90",
  bone: "#eee7dd",
  blood: "#df202e",
  arterial: "#ff4549"
}

const SANS = "'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

const MONO = "'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace"

const STYLE = `
@media (max-width: 620px) {
  .bw-body { margin: 0 !important; }
  .bw-outer { padding: 0 !important; }
  .bw-shell { border-radius: 0 !important; }
  .bw-pad { padding-left: 18px !important; padding-right: 18px !important; }
  .bw-card { padding-left: 20px !important; padding-right: 20px !important; }
  .bw-card-top { padding-top: 20px !important; }
  .bw-card-bottom { padding-bottom: 20px !important; }
  .bw-card-frame { padding-left: 12px !important; padding-right: 12px !important; }
  .bw-h1 { font-size: 22px !important; line-height: 28px !important; }
}
`

export const esc = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

const label = (text: string) =>
  `<div style="font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:0.08em;text-transform:uppercase;color:${C.ash}">${esc(text)}</div>`

const paragraph = (text: string): Block => ({
  html: `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:24px;color:${C.bone}">${esc(text)}</p>`,
  text
})

/** The call to action, its link on its own line in the text. `icon` follows the label (an arrow by default). */
export const button = (text: string, href: string, icon = "&rarr;"): Block => ({
  html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td style="background-color:${C.arterial};border-radius:2px">
<a href="${esc(href)}" style="display:inline-block;padding:14px 22px;font-family:${MONO};font-size:15px;font-weight:600;line-height:20px;color:${C.void};text-decoration:none">${esc(text)}&nbsp;&nbsp;${icon}</a>
</td></tr></table>`,
  text: `${text}: ${href}`
})

/** A quieter link than `button`, outlined, for a second thing the person can do. */
export const secondary = (text: string, href: string): Block => ({
  html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td style="border:1px solid ${C.arterial};border-radius:2px">
<a href="${esc(href)}" style="display:inline-block;padding:11px 18px;font-family:${MONO};font-size:14px;font-weight:600;line-height:20px;color:${C.arterial};text-decoration:none">${esc(text)}&nbsp;&nbsp;&rarr;</a>
</td></tr></table>`,
  text: `${text}: ${href}`
})

/** Things to do or bring, each with an empty box to tick. */
export const checklist = (title: string, items: ReadonlyArray<string>): Block => ({
  html: box(
    `${label(title)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px">
${items
  .map(
    (
      item
    ) => `<tr><td width="26" valign="top" style="width:26px;padding:8px 0 0"><div style="width:14px;height:14px;margin-top:3px;border:1px solid ${C.ash};border-radius:2px;font-size:0;line-height:0">&nbsp;</div></td>
<td valign="top" style="padding:8px 0 0;font-family:${SANS};font-size:15px;line-height:21px;color:${C.bone}">${esc(item)}</td></tr>`
  )
  .join("\n")}
</table>`
  ),
  text: [`${title}:`, ...items.map((item) => `[ ] ${item}`)].join("\n")
})

const box = (inner: string, margin = "0 0 20px") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:${margin};background-color:${C.crypt};border:1px solid ${C.vein}"><tr><td style="padding:16px 18px">${inner}</td></tr></table>`

/** Something the person reads out or types: a check-in code, a link (smaller when it's long). */
export const code = (title: string, value: string, note?: string): Block => ({
  html: box(
    `${label(title)}
<div style="padding-top:6px;font-family:${MONO};font-size:${value.length > 12 ? "18px;line-height:26px" : "28px;line-height:36px"};font-weight:600;letter-spacing:0.12em;color:${C.bone};word-break:break-all">${esc(value)}</div>${
      note
        ? `\n<div style="padding-top:4px;font-family:${SANS};font-size:14px;line-height:20px;color:${C.ash}">${esc(note)}</div>`
        : ""
    }`
  ),
  text: `${title}: ${value}${note ? ` (${note})` : ""}`
})

/** A line for the person to paste into their agent, under the button. */
export const prompt = (title: string, line: string): Block => ({
  html: `${label(title)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;table-layout:fixed;background-color:${C.crypt};border-left:2px solid ${C.arterial}"><tr><td style="padding:14px 16px;font-family:${MONO};font-size:14px;line-height:21px;color:${C.bone};word-break:break-word;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all"><span style="color:${C.arterial}">&gt;</span> ${esc(line)}</td></tr></table>`,
  text: `${title}:\n> ${line}`
})

export interface Place {
  readonly name: string
  readonly address: string
  /** An ISO instant, and the IANA zone of the center. */
  readonly start: string
  readonly timezone: string
  /** The readable time (time.ts's `localTime`), as the text version shows it. */
  readonly local: string
  /** A small label over the block, e.g. "Requested time". */
  readonly title?: string
}

const part = (start: string, timeZone: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(new Date(start))

/** The appointment: a calendar day, then the center, its address and the time, every piece a link to Google Maps. */
export const appointment = (place: Place): Block => {
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name}, ${place.address}`)}`
  const a = `href="${esc(map)}" style="text-decoration:none;color:inherit"`
  const month = part(place.start, place.timezone, { month: "short" }).toUpperCase()
  const day = part(place.start, place.timezone, { day: "numeric" })
  const weekday = part(place.start, place.timezone, { weekday: "short" }).toUpperCase()
  const date = part(place.start, place.timezone, { weekday: "long", month: "long", day: "numeric" })
  const time = part(place.start, place.timezone, { hour: "numeric", minute: "2-digit", timeZoneName: "short" })

  const calendar = `<a ${a}><table role="presentation" width="64" cellpadding="0" cellspacing="0" border="0" style="width:64px;border:1px solid ${C.vein}">
<tr><td align="center" style="background-color:${C.blood};padding:3px 0;font-family:${MONO};font-size:11px;line-height:16px;font-weight:700;letter-spacing:0.1em;color:${C.bone}">${month}</td></tr>
<tr><td align="center" style="background-color:${C.void};padding:6px 0 2px;font-family:${MONO};font-size:26px;line-height:30px;font-weight:600;color:${C.bone}">${day}</td></tr>
<tr><td align="center" style="background-color:${C.void};padding:0 0 6px;font-family:${MONO};font-size:10px;line-height:14px;letter-spacing:0.1em;color:${C.ash}">${weekday}</td></tr>
</table></a>`

  const details = `<a ${a}><div style="font-family:${SANS};font-size:16px;line-height:22px;font-weight:600;color:${C.bone}">${esc(date)}, ${esc(time)}</div></a>
<a ${a}><div style="padding-top:6px;font-family:${SANS};font-size:15px;line-height:21px;color:${C.bone}">${esc(place.name)}</div></a>
<a ${a}><div style="font-family:${SANS};font-size:14px;line-height:20px;color:${C.ash}">${esc(place.address)}</div></a>
<a href="${esc(map)}" style="display:inline-block;padding-top:8px;font-family:${MONO};font-size:12px;line-height:16px;color:${C.arterial};text-decoration:none">Open in Google Maps &#8599;</a>`

  return {
    html: `${place.title ? label(place.title) : ""}${box(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="64" valign="top" style="width:64px">${calendar}</td>
<td valign="top" style="padding-left:16px">${details}</td>
</tr></table>`,
      place.title ? "8px 0 20px" : "0 0 20px"
    )}`,
    text: [
      ...(place.title ? [`${place.title}:`] : []),
      `When: ${place.local}, local time at the center`,
      `Where: ${place.name}, ${place.address}`,
      `Map: ${map}`
    ].join("\n")
  }
}

export interface Summary {
  /** E.g. the order's id, on the summary's top line. */
  readonly reference?: string
  readonly items: ReadonlyArray<{ readonly name: string; readonly detail?: string; readonly cents: number }>
  /** Lines between the items and the total (a subtotal, discounts as negative cents). */
  readonly adjustments: ReadonlyArray<{ readonly name: string; readonly cents: number }>
  readonly total: { readonly name: string; readonly cents: number }
  /** Under the total, e.g. how it was paid. */
  readonly note?: string
}

const dollars = (cents: number) =>
  `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** An order summary, as a shop's receipt lays it out: items, then the adjustments, then the total. */
export const summary = (s: Summary): Block => {
  const cell = (style: string, content: string, align = "left") =>
    `<td align="${align}" valign="top" style="${style}">${content}</td>`

  const items = s.items
    .map(
      (item, i) => `<tr>
${cell(
  `padding:12px 0;${i > 0 ? `border-top:1px solid ${C.vein};` : ""}font-family:${SANS};font-size:15px;line-height:21px;color:${C.bone}`,
  `${esc(item.name)}${item.detail ? `<div style="font-size:13px;line-height:18px;color:${C.ash}">${esc(item.detail)}</div>` : ""}`
)}
${cell(`padding:12px 0 12px 16px;${i > 0 ? `border-top:1px solid ${C.vein};` : ""}font-family:${MONO};font-size:14px;line-height:21px;color:${C.bone};white-space:nowrap`, dollars(item.cents), "right")}
</tr>`
    )
    .join("\n")

  const adjustments = s.adjustments
    .map(
      (line, i) => `<tr>
${cell(`padding:${i === 0 ? "14px" : "4px"} 0 4px;font-family:${SANS};font-size:14px;line-height:20px;color:${C.ash}`, esc(line.name))}
${cell(`padding:${i === 0 ? "14px" : "4px"} 0 4px 16px;font-family:${MONO};font-size:14px;line-height:20px;color:${line.cents < 0 ? C.arterial : C.bone};white-space:nowrap`, dollars(line.cents), "right")}
</tr>`
    )
    .join("\n")

  const html = box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td colspan="2" style="padding-bottom:4px">${label("Order summary")}${s.reference ? `<div style="font-family:${MONO};font-size:11px;line-height:16px;color:${C.ash};word-break:break-all">${esc(s.reference)}</div>` : ""}</td></tr>
${items}
<tr><td colspan="2" style="border-top:1px solid ${C.vein};font-size:0;line-height:0">&nbsp;</td></tr>
${adjustments}
<tr>
${cell(`padding-top:14px;${s.adjustments.length > 0 ? `border-top:1px solid ${C.vein};` : ""}font-family:${SANS};font-size:16px;line-height:24px;font-weight:600;color:${C.bone}`, esc(s.total.name))}
${cell(`padding-top:14px;${s.adjustments.length > 0 ? `border-top:1px solid ${C.vein};` : ""}font-family:${MONO};font-size:22px;line-height:24px;font-weight:600;color:${C.bone};white-space:nowrap`, `<span style="font-size:11px;letter-spacing:0.08em;color:${C.ash}">USD&nbsp;</span>${dollars(s.total.cents)}`, "right")}
</tr>
${s.note ? `<tr><td colspan="2" style="padding-top:8px;font-family:${SANS};font-size:13px;line-height:18px;color:${C.ash}">${esc(s.note)}</td></tr>` : ""}
</table>`)

  const text = [
    `Order summary${s.reference ? ` (${s.reference})` : ""}`,
    ...s.items.map((item) => `  ${item.name}: ${dollars(item.cents)}`),
    ...s.adjustments.map((line) => `  ${line.name}: ${dollars(line.cents)}`),
    `  ${s.total.name}: ${dollars(s.total.cents)}`,
    ...(s.note ? [`  ${s.note}`] : [])
  ].join("\n")

  return { html, text }
}

/**
 * mdxcn's box frame: a dashed edge with `+` at each corner, centred on the line. The zero-height first row fixes the
 * five columns (8, 8, the body, 8, 8), so each `+` sits over its edge.
 */
const frame = (inner: string) => {
  const plus = `<td colspan="2" width="16" height="16" align="center" valign="middle" style="width:16px;height:16px;font-family:${MONO};font-size:14px;line-height:16px;color:${C.frame}">+</td>`
  const edge = `<td valign="top" style="height:16px;vertical-align:top"><div style="height:7px;border-bottom:1px dashed ${C.frame};font-size:0;line-height:0">&nbsp;</div></td>`

  const spacer = (width?: number) =>
    `<td${width ? ` width="${width}"` : ""} style="${width ? `width:${width}px;` : ""}height:0;padding:0;font-size:0;line-height:0"></td>`

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed">
<tr>${spacer(8)}${spacer(8)}${spacer()}${spacer(8)}${spacer(8)}</tr>
<tr>${plus}${edge}${plus}</tr>
<tr>
<td width="8" style="width:8px"></td>
<td colspan="3" class="bw-pad" style="padding:20px 28px 12px;border-left:1px dashed ${C.frame};border-right:1px dashed ${C.frame}">
${inner}
</td>
<td width="8" style="width:8px"></td>
</tr>
<tr>${plus}${edge}${plus}</tr>
</table>`
}

/** The email as plain text and HTML. */
export const renderEmail = (content: EmailContent, subject: string) => {
  const body = content.body.map((p) => (typeof p === "string" ? paragraph(p) : p))
  const after = content.after ?? []
  const preview = [content.heading, ...content.body.filter((p) => typeof p === "string")].join(" ")

  const text = [
    content.heading,
    ...body.map((b) => b.text),
    ...after,
    `bloodwork.sh · Your orders: ${ORDERS} · Questions? Reply to this email.`
  ].join("\n\n")

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(subject)}</title>
<style>${STYLE}</style>
</head>
<body class="bw-body">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview.slice(0, 160))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" class="bw-outer" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.void}" class="bw-shell" style="max-width:580px;background-color:${C.void};border-radius:12px;border-collapse:separate">
<tr><td class="bw-card bw-card-top" style="padding:28px 28px 18px">
<span style="font-family:${MONO};font-size:15px;font-weight:700;color:${C.bone}"><span style="color:${C.arterial}">&#9632;</span> bloodwork.sh</span>
</td></tr>
<tr><td class="bw-card-frame" style="padding:0 20px">
${frame(`<h1 class="bw-h1" style="margin:0 0 16px;font-family:${SANS};font-size:26px;line-height:32px;font-weight:600;letter-spacing:-0.01em;color:${C.bone}">${esc(content.heading)}</h1>
${body.map((b) => b.html).join("\n")}
${after.length > 0 ? `<div style="border-top:1px solid ${C.vein};padding-top:16px;margin-top:4px">\n${after.map((p) => `<p style="margin:0 0 12px;font-family:${SANS};font-size:14px;line-height:20px;color:${C.ash}">${esc(p)}</p>`).join("\n")}\n</div>` : ""}`)}
</td></tr>
<tr><td class="bw-card bw-card-bottom" style="padding:14px 28px 28px;font-family:${MONO};font-size:12px;line-height:18px;color:${C.ash}">
bloodwork.sh &middot; <a href="${ORDERS}" style="color:${C.arterial};text-decoration:underline">Your orders</a> &middot; Questions? Reply to this email.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`

  return { text, html }
}
