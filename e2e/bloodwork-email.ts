// bloodwork.sh's patient emails (apps/bloodwork/src/email.ts), rendered with sample data by `bun run email:preview`
// (apps/bloodwork/scripts/email-preview.ts), no stack needed:
//
// 1. Every email renders once, with a subject that starts "[Sandbox] " (bloodwork.sh runs in sandbox mode), HTML and a
//    text version.
// 2. Each email's text version carries every link its HTML does, and both carry the email's facts (the time, the
//    center, the code, the amounts, the links), as emails.json lists them.
// 3. No email carries a result: no unit of a measured value, no interpretation.
// 4. Each email at phone (390 px) and desktop (720 px) widths, as a screenshot.
//
//   bun e2e/bloodwork-email.ts
//
// Artifacts (each email's HTML and text, emails.json, the screenshots, index.html, summary.md) in
// .e2e/<timestamp>/bloodwork-email/.
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { chromium } from "playwright"
import { artifacts } from "./bloodwork-artifacts.ts"
import { check, section } from "./harness.ts"

const REPO = resolve(import.meta.dirname, "..")

const { dir, facts, save, finish } = await artifacts("bloodwork-email")

const out = `${dir}/emails`

section("bloodwork-email")

interface Email {
  readonly name: string
  readonly subject: string
  readonly attachments: ReadonlyArray<string>
  readonly facts: ReadonlyArray<string>
}

const rendered = Bun.spawnSync(["bun", "apps/bloodwork/scripts/email-preview.ts", out], { cwd: REPO })

const emails: ReadonlyArray<Email> = rendered.success ? JSON.parse(await readFile(`${out}/emails.json`, "utf8")) : []

const read = async (email: Email) => ({
  html: await readFile(`${out}/${email.name}.html`, "utf8"),
  text: await readFile(`${out}/${email.name}.txt`, "utf8")
})

const unescape = (html: string) =>
  html.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">")

/** A measured value's unit, or a word that interprets a result. */
const RESULT =
  /\d\s*(mg\/dL|ng\/mL|ng\/dL|pg\/mL|mmol\/L|g\/dL|mIU\/L|uIU\/mL|µg\/dL|U\/L|x10E3\/uL)|\b(abnormal|out of range|reference range|in range|elevated|deficient)\b/i

await check("1. every email renders once, with a [Sandbox] subject, HTML and text", async (c) => {
  c.expect(rendered.success, `email:preview failed: ${rendered.stderr.toString().slice(0, 400)}`)
  c.expect(emails.length >= 21, `${emails.length} emails`)

  for (const email of emails) {
    const { html, text } = await read(email)
    c.expect(email.subject.length > 0, `${email.name} has no subject`)
    c.expect(email.subject.startsWith("[Sandbox] "), `${email.name}: "${email.subject}" doesn't start "[Sandbox] "`)
    c.expect(html.startsWith("<!doctype html>") && text.length > 0, `${email.name} is empty`)
  }

  facts.push(`${emails.length} emails: ${emails.map((e) => e.name).join(", ")}`)
})

await check("2. each text version carries its HTML's links, and both carry the email's facts", async (c) => {
  const browser = await chromium.launch()

  try {
    for (const email of emails) {
      const { html, text } = await read(email)
      const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => unescape(m[1]!))
      const missing = links.filter((l) => !text.includes(l))
      c.expect(missing.length === 0, `${email.name}'s text lacks ${missing.join(", ")}`)

      const page = await browser.newPage()
      await page.setContent(html)
      const shown = await page.innerText("body")
      await page.close()

      for (const fact of email.facts) {
        c.expect(text.includes(fact), `${email.name}'s text lacks "${fact}"`)
        c.expect(shown.includes(fact) || links.includes(fact), `${email.name}'s HTML lacks "${fact}"`)
      }
    }
  } finally {
    await browser.close()
  }

  facts.push(`Every link and fact checked in ${emails.length} emails' HTML and text`)
})

await check("3. no email carries a result", async (c) => {
  for (const email of emails) {
    const { html, text } = await read(email)
    const found = RESULT.exec(text) ?? RESULT.exec(html)
    c.expect(!found, `${email.name} carries "${found?.[0]}"`)
  }
})

await check("4. each email at phone and desktop widths", async (c) => {
  const browser = await chromium.launch()
  let shots = 0

  try {
    for (const email of emails) {
      const { html } = await read(email)

      for (const [size, width] of [
        ["phone", 390],
        ["desktop", 720]
      ] as const) {
        const page = await browser.newPage({ viewport: { width, height: 600 }, deviceScaleFactor: 2 })
        await page.setContent(html)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        c.expect(!overflow, `${email.name} scrolls sideways at ${width} px`)
        await save(`${email.name}-${size}.png`, await page.screenshot({ fullPage: true }))
        await page.close()
        shots++
      }
    }
  } finally {
    await browser.close()
  }

  facts.push(`${shots} screenshots, none scrolling sideways`)
})

await finish("What was rendered", [`Every email is in ${out}/index.html.`])
