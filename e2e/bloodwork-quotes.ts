// bloodwork's quotes, consent and the quote's page (apps/bloodwork/src/{mcp,quotes,session}.ts) under `alchemy dev`,
// as an agent drives the MCP at the root of mcp.localhost:8710 and a patient uses the page, against Junction's sandbox.
//
// Checks tests and slots (Arizona: Labcorp only, Quest's centers there being Sonora Quest's); a quote for ApoB + HbA1c
// (both labs run them) that defaults to the cheaper lab with a nearby slot and re-prices on a lab switch (checked
// against Junction's estimate and the price rule); the consent email (read from alchemy's dev mail capture) whose link
// verifies the email and takes consent; a slot and a test picked on the page; the results box ticked for Texas and
// unticked for Washington; a 17-year-old refused; and New York, New Jersey and Rhode Island refused (quote by address,
// find_slots by ZIP).
//
// And the response convention: every tool's outputSchema (each answer validated against it), search_tests'
// `results[i]` answering `tests[i]` (a duplicate and a not_found among them), its routing (`pricing.state_source`, each
// lab's LOINC-coded `reports`, `loinc_match`, a panel's every result), quote's `lab_choice.reason` and `not_offered`,
// `next` only where a quote waits, and structured errors (code, message, guidance, retryable, details, next), bad
// arguments included.
//
//   bun e2e/bloodwork-quotes.ts
//
// Starts `alchemy dev` (stage dev-bloodwork, :8710) unless it's up; needs the root .env's JUNCTION_API_KEY (the sandbox
// key). Artifacts (MCP transcript, captured emails, screenshots, summary.md) in .e2e/<timestamp>/bloodwork-quotes/.

import { readdir, readFile, stat } from "node:fs/promises"
import { resolve } from "node:path"
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { chromium, type Page } from "playwright"
import { Junction, JunctionConfig } from "../apps/bloodwork/src/junction.ts"
import { artifacts, capturedEmails, cron, d1, mcpShapes, shapesChecked, startStack } from "./bloodwork-artifacts.ts"
import { check, type Json, section } from "./harness.ts"
import { legacyMcpChecks } from "./legacyMcp.ts"

const REPO = resolve(import.meta.dirname, "..")

const BASE = "http://localhost:8710"

const MCP_HOST = "mcp.localhost:8710"

const MAIL = resolve(REPO, ".alchemy/local/email/text")

const { facts, save, finish } = await artifacts("bloodwork-quotes")

// ── MCP ───────────────────────────────────────────────────────────────────────

type ToolResult = {
  content: Array<{ type: string; text?: string }>
  structuredContent?: Record<string, unknown>
  isError?: boolean
}

const META = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": { name: "e2e", version: "0" }
}

const transcript: Array<{ method: string; params: unknown; response: unknown }> = []

const shapes = mcpShapes()

const rpc = async (method: string, params: Record<string, unknown>, name?: string) => {
  const response = await fetch(`${BASE}/`, {
    method: "POST",
    headers: {
      host: MCP_HOST,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(name ? { "mcp-name": name } : {})
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: META } })
  })

  const message = (await response.json()) as { result?: unknown; error?: { message: string } }
  transcript.push({ method, params, response: message })

  if (method === "tools/call") await shapes.record(String(params.name), message.result as Json)

  return message
}

const call = async (name: string, args: Record<string, unknown>) => {
  const message = await rpc("tools/call", { name, arguments: args }, name)

  if (!message.result) throw new Error(`${name}: ${JSON.stringify(message.error)}`)

  return message.result as ToolResult
}

/** A refused call's structured error and `next`, or a failed check if it wasn't refused. */
const refusal = async (name: string, args: Record<string, unknown>) => {
  const result = await call(name, args)

  if (!result.isError) throw new Error(`${name} wasn't refused: ${JSON.stringify(result).slice(0, 300)}`)

  return { ...(result.structuredContent as Json), text: result.content[0]?.text ?? "" } as {
    error: { code: string; message: string; guidance: string; retryable: boolean; details: Json }
    next?: Array<{ tool: string; args?: Json; why: string }>
    text: string
  }
}

/** A tool's structured answer, or a failed check with its refusal. */
const answer = async <T = Json>(name: string, args: Record<string, unknown>) => {
  const result = await call(name, args)

  if (result.isError) throw new Error(`${name} refused: ${result.content[0]?.text}`)

  return result.structuredContent as T
}

// ── Junction, for the expected prices ─────────────────────────────────────────

const junctionLayer = Junction.layer.pipe(Layer.provide(Layer.mergeAll(JunctionConfig.layer, FetchHttpClient.layer)))

const estimate = (codes: Array<string>, state: string) =>
  Effect.runPromise(
    Effect.flatMap(Junction, (j) => j.estimatePricing(codes, state)).pipe(Effect.provide(junctionLayer))
  ).then((e) => e.data[0]!.aggregate_pricing.base_amount_minor!)

const card = (estimateCents: number) => Math.floor((estimateCents * 110 + 50) / 100) + 200

const wallet = (cardCents: number) => Math.floor((cardCents * 97 + 50) / 100)

// ── mail ──────────────────────────────────────────────────────────────────────

/** The consent email for `quoteId` from the dev capture, waiting up to 10 s. */
const consentEmail = async (quoteId: string) => {
  for (let waited = 0; waited < 10_000; waited += 500) {
    const files = await readdir(MAIL).catch(() => [])

    for (const file of files) {
      const text = await readFile(`${MAIL}/${file}`, "utf8")

      if (text.includes(`/q/${quoteId}?t=`)) {
        const htmlDir = resolve(MAIL, "../html")

        const htmls = await Promise.all(
          (await readdir(htmlDir).catch(() => [])).map((f) => readFile(`${htmlDir}/${f}`, "utf8"))
        )

        const html = htmls.find((h) => h.includes(`/q/${quoteId}?t=`)) ?? ""

        return { file, text, html, mtime: (await stat(`${MAIL}/${file}`)).mtime }
      }
    }

    await Bun.sleep(500)
  }

  throw new Error(`no consent email for ${quoteId} in ${MAIL}`)
}

const linkIn = (text: string) => {
  const link = text.match(/http:\/\/localhost:8710\/q\/q_[0-9a-f]{32}\?t=[\w.-]+/)?.[0]

  if (!link) throw new Error("the email has no consent link")

  return link
}

// ── the run ───────────────────────────────────────────────────────────────────

const PATIENT = {
  first_name: "Ada",
  last_name: "Lovelace",
  dob: "1985-12-10",
  sex: "female",
  email: "ada.e2e@example.com",
  phone: "+15125550123",
  address: { line1: "500 W 2nd St", city: "Austin", state: "TX", zip: "78701" }
}

const WA_PATIENT = {
  ...PATIENT,
  first_name: "Grace",
  last_name: "Hopper",
  email: "grace.e2e@example.com",
  phone: "+12065550123",
  address: { line1: "1229 Madison St", city: "Seattle", state: "WA", zip: "98104" }
}

const stop = await startStack()

const browser = await chromium.launch()

const shot = async (page: Page, name: string) => {
  await save(name, await page.screenshot({ fullPage: true }))
}

try {
  section("bloodwork-quotes")
  const tests: Array<{ quest: string; labcorp: string }> = []
  let quoteId = ""
  let quoted: Json = {}

  await check(
    "tools/list: search_tests, find_slots, quote, handoff, get_order, each with an outputSchema of its success shape or the error shape (order's also x402's PaymentRequired)",
    async (c) => {
      const message = await rpc("tools/list", {})
      const tools = (message.result as { tools: Array<{ name: string; outputSchema?: Json }> }).tools
      const names = tools.map((t) => t.name)
      c.expect(
        ["search_tests", "find_slots", "quote", "handoff", "get_order"].every((n) => names.includes(n)),
        `tools: ${names.join(", ")}`
      )

      for (const tool of tools.filter((t) => t.name !== "submit_feedback")) {
        const schema = tool.outputSchema
        const errorBranch = schema?.anyOf?.some((branch: Json) => branch.required?.includes("error"))
        c.expect(
          schema?.type === "object" && schema.anyOf?.length === (tool.name === "order" ? 3 : 2) && errorBranch,
          `${tool.name}: ${JSON.stringify(schema)?.slice(0, 200)}`
        )
      }

      await save("tools-list.json", message.result)
    }
  )

  await check("submit_feedback stores the agent's feedback and answers its id", async (c) => {
    const reply = await answer<{ id: string }>("submit_feedback", {
      message: "e2e: search_tests priced ApoB",
      kind: "praise"
    })

    c.expect(/^fb_[0-9a-f]{32}$/.test(reply.id), JSON.stringify(reply))
  })

  await check("a plain GET of the MCP URL redirects to the homepage; MCP's SSE GET stays 405", async (c) => {
    for (const accept of ["text/html,application/xhtml+xml,*/*;q=0.8", "text/markdown, text/html, */*", undefined]) {
      const response = await fetch(`${BASE}/`, {
        redirect: "manual",
        headers: { host: MCP_HOST, ...(accept === undefined ? {} : { accept }) }
      })

      c.expect(
        response.status === 302 && response.headers.get("location") === `${BASE}/`,
        `GET (${accept ?? "no Accept"}): ${response.status} → ${response.headers.get("location")}`
      )
    }

    const sse = await fetch(`${BASE}/`, { headers: { host: MCP_HOST, accept: "text/event-stream" } })
    c.expect(sse.status === 405, `GET text/event-stream: ${sse.status}`)
  })

  // codex-cli and other clients on the older protocol (initialize, no request metadata).
  await legacyMcpChecks({
    label: "older MCP clients",
    url: `${BASE}/`,
    host: MCP_HOST,
    call: {
      name: "search_tests",
      arguments: { tests: ["apolipoprotein b"], zip: "78701" },
      verify: (result) => {
        const results = result.structuredContent?.results
        const matches = Array.isArray(results) ? results[0]?.matches : undefined

        return Array.isArray(matches) && matches.length > 0
          ? undefined
          : `no tests: ${JSON.stringify(result).slice(0, 200)}`
      }
    },
    save
  })

  type Version = {
    code: string
    reports: Array<{ name: string; result_code: string | null; loinc: string | null; unit: string | null }>
    turnaround_days: { typical: number | null; worst: number | null }
    price: { card_cents: number; wallet_cents: number } | null
  }

  type Match = {
    name: string
    type: string | null
    loinc_match?: boolean
    labs: { quest?: Array<Version>; labcorp?: Array<Version> }
  }

  type Searched = {
    pricing: { state: string; state_source: string; nearest_center?: Json }
    results: Array<{ query: string; status: string; matches: Array<Match>; more_matches: number; reason?: string }>
    order_fees: Record<string, { card_cents: number; wallet_cents: number; junction_cents: Record<string, number> }>
  }

  /** A match's version with this lab code. */
  const version = (match: Match, lab: "quest" | "labcorp", code: string) =>
    match.labs[lab]?.find((v) => v.code === code)

  let searched: Searched = { pricing: { state: "", state_source: "" }, results: [], order_fees: {} }

  await check(
    "search_tests finds ApoB and HbA1c in one call, prices each test, and each lab's once-per-order fees, with draws",
    async (c) => {
      const found = await answer<
        Searched & {
          draws: Record<
            string,
            {
              nearest: { local: string }
              soonest: { start: string; start_local: string; utc: string; local: string }
            } | null
          >
        }
      >("search_tests", { tests: ["apolipoprotein b", "hemoglobin a1c"], zip: "78701", radius_miles: 10 })

      await save("search-apob-a1c.json", found)
      searched = found
      c.expect(found.pricing.state === "TX", `state ${found.pricing.state}`)
      c.expect(
        found.pricing.state_source === "nearest_center" && found.pricing.nearest_center?.state === "TX",
        `pricing ${JSON.stringify(found.pricing)}`
      )
      c.expect(found.results.length === 2, `${found.results.length} results`)

      for (const [index, [quest, labcorp]] of (
        [
          ["5224", "167015"],
          ["496", "001453"]
        ] as const
      ).entries()) {
        const result = found.results[index]!
        c.expect(result.status === "found" && result.reason === undefined, `${result.query}: ${result.status}`)
        const both = result.matches.find((m) => version(m, "quest", quest) && version(m, "labcorp", labcorp))
        c.expect(both, `${result.query}: no match with Quest ${quest} and Labcorp ${labcorp}`)
        const q = version(both!, "quest", quest)!.price
        const l = version(both!, "labcorp", labcorp)!.price
        c.expect(q && l && q.wallet_cents < q.card_cents, `${result.query}: prices ${JSON.stringify({ q, l })}`)
        tests.push({ quest, labcorp })
        c.note(`${both!.name}: Quest ${q!.card_cents}¢, Labcorp ${l!.card_cents}¢`)
      }

      for (const lab of ["quest", "labcorp"]) {
        const fees = found.order_fees[lab]
        c.expect(
          fees &&
            fees.card_cents > 0 &&
            fees.junction_cents.physician !== undefined &&
            fees.junction_cents.draw !== undefined,
          `${lab} fees ${JSON.stringify(fees)}`
        )
        c.note(`${lab} fees ${fees!.card_cents}¢ (${JSON.stringify(fees!.junction_cents)})`)
      }

      c.expect(
        Object.values(found.draws).some(
          (d) =>
            d &&
            /[A-Z]{2,4}T$/.test(d.soonest.local) &&
            /UTC$/.test(d.soonest.utc) &&
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?[+-]\d{2}:\d{2}$/.test(d.soonest.start_local) &&
            Date.parse(d.soonest.start_local) === Date.parse(d.soonest.start)
        ),
        `no draw with all four times (UTC and local, ISO and readable): ${JSON.stringify(found.draws)}`
      )
    }
  )

  await check(
    "search_tests takes abbreviations and loose spellings: each finds the marker its full name does",
    async (c) => {
      const expected: Record<string, string> = {
        ApoB: "5224",
        "apo b": "5224",
        "Apo-B": "5224",
        "hgb a1c": "496",
        HbA1c: "496",
        "lp a": "34604",
        "Lp(a)": "34604"
      }

      const found = await answer<Searched>("search_tests", { tests: Object.keys(expected), state: "TX" })

      await save("search-spellings.json", found)

      for (const result of found.results) {
        const codes = result.matches.map((m) => m.labs.quest?.[0]?.code)
        c.expect(codes[0] === expected[result.query], `${result.query}: first Quest codes ${codes.join(", ")}`)
      }
    }
  )

  await check(
    "search_tests refuses without a zip or state (location_needed), and in New York (unserved_state)",
    async (c) => {
      const nowhere = await refusal("search_tests", { tests: ["apob"] })
      c.expect(nowhere.error.code === "location_needed" && nowhere.error.retryable === false, JSON.stringify(nowhere))
      c.expect(nowhere.text === `${nowhere.error.message} ${nowhere.error.guidance}`, `text ${nowhere.text}`)
      const ny = await refusal("search_tests", { tests: ["apob"], zip: "10001" })
      c.expect(ny.error.code === "unserved_state" && ny.error.details.state === "NY", JSON.stringify(ny.error))
      c.expect(ny.next === undefined, `search_tests' refusal has next: ${JSON.stringify(ny.next)}`)
      facts.push(`location_needed: ${nowhere.text}`, `unserved_state (10001): ${ny.text}`)
    }
  )

  await check(
    "search_tests: results[i] answers tests[i], a duplicate echoed and a miss not_found with its reason",
    async (c) => {
      const found = await answer<Searched & { next?: unknown }>("search_tests", {
        tests: ["apob", "apob", "zzqx"],
        state: "TX"
      })

      await save("search-aligned.json", found)
      c.expect(found.results.length === 3, `${found.results.length} results`)
      c.expect(found.results.map((r) => r.query).join() === "apob,apob,zzqx", found.results.map((r) => r.query).join())

      const [first, second, miss] = found.results as [
        Searched["results"][number],
        Searched["results"][number],
        Searched["results"][number]
      ]

      c.expect(first.status === "found" && JSON.stringify(first) === JSON.stringify(second), "the duplicate differs")
      c.expect(
        miss.status === "not_found" && miss.matches.length === 0 && /zzqx/.test(miss.reason ?? ""),
        JSON.stringify(miss)
      )
      c.expect(
        found.pricing.state_source === "given" && found.pricing.nearest_center === undefined,
        JSON.stringify(found.pricing)
      )
      c.expect(found.next === undefined, "search_tests answered next")
      c.expect(first.matches.length <= 3, `${first.matches.length} matches`)
      facts.push(
        `search ["apob","apob","zzqx"]: ${found.results.map((r) => `${r.status} (${r.matches.length} + ${r.more_matches} more)`).join(", ")}; miss: ${miss.reason}`
      )
    }
  )

  await check(
    "search_tests shows each lab's LOINC-coded reports, turnaround and whether the LOINCs match",
    async (c) => {
      const found = await answer<Searched>("search_tests", { tests: ["5224", "apolipoprotein b"], state: "TX" })
      await save("search-apob-loinc.json", found)
      const [byCode, byName] = [found.results[0]!, found.results[1]!]
      c.expect(
        byCode.matches.length === 1 && version(byCode.matches[0]!, "quest", "5224"),
        `5224, a Quest code, doesn't name its test alone: ${JSON.stringify(byCode.matches).slice(0, 300)}`
      )
      c.expect(byName.matches.length === 1, `${byName.matches.length} matches for apolipoprotein b, a full name`)
      const apob = byName.matches[0]!
      const quest = version(apob, "quest", "5224")
      const labcorp = version(apob, "labcorp", "167015")
      c.expect(quest && labcorp, `versions ${JSON.stringify(apob.labs).slice(0, 300)}`)

      for (const v of [quest!, labcorp!]) {
        c.expect(
          v.reports.some((r) => r.loinc === "1884-6" && r.result_code !== null && r.unit === "mg/dL"),
          `${v.code} reports ${JSON.stringify(v.reports)}`
        )
        c.expect(v.turnaround_days.typical !== null, `${v.code} turnaround ${JSON.stringify(v.turnaround_days)}`)
      }

      c.expect(apob.loinc_match === true, `loinc_match ${apob.loinc_match}`)
      facts.push(
        `ApoB: ${(["quest", "labcorp"] as const).map((lab) => `${lab} ${apob.labs[lab]!.map((v) => `${v.code} (LOINC ${v.reports.map((r) => r.loinc).join("/")}, ${v.turnaround_days.typical}/${v.turnaround_days.worst} days)`).join(", ")}`).join("; ")}; loinc_match ${apob.loinc_match}`
      )
    }
  )

  await check("search_tests: a panel lists every result it reports", async (c) => {
    const found = await answer<Searched>("search_tests", { tests: ["lipid panel"], state: "TX" })
    await save("search-lipid-panel.json", found)
    const panelNamed = (m: { name: string }) => /lipid panel/i.test(m.name)
    const panel = found.results[0]!.matches.find(panelNamed)
    c.expect(panel, `no lipid panel among ${found.results[0]!.matches.map((m) => m.name).join(", ")}`)

    for (const lab of ["quest", "labcorp"] as const) {
      for (const v of panel!.labs[lab] ?? []) {
        const names = v.reports.map((r) => r.name.toLowerCase()).join("; ")
        c.expect(v.reports.length >= 4 && /hdl/.test(names) && /triglyceride/.test(names), `${lab} ${v.code}: ${names}`)
      }
    }

    facts.push(
      `${panel!.name}: ${(["quest", "labcorp"] as const).flatMap((lab) => (panel!.labs[lab] ?? []).map((v) => `${lab} ${v.code} reports ${v.reports.map((r) => r.name).join(", ")}`)).join("; ")}; loinc_match ${panel!.loinc_match}`
    )
  })

  await check("bad arguments are an isError tool result with invalid_arguments, not JSON-RPC -32602", async (c) => {
    const message = await rpc(
      "tools/call",
      { name: "search_tests", arguments: { tests: ["apob"], zip: "7870" } },
      "search_tests"
    )

    await save("search-bad-zip.json", message)
    const result = message.result as ToolResult | undefined
    c.expect(!message.error && result?.isError === true, `answered ${JSON.stringify(message).slice(0, 300)}`)
    const error = (result!.structuredContent as Json).error
    c.expect(
      error.code === "invalid_arguments" && error.details.issues.some((i: Json) => i.path.join(".") === "zip"),
      JSON.stringify(error)
    )
    facts.push(`invalid_arguments (zip "7870"): ${result!.content[0]?.text}`)
  })

  await check("an unknown quote is quote_not_found", async (c) => {
    const missing = await refusal("get_order", { quote_id: `q_${"0".repeat(32)}` })
    c.expect(
      missing.error.code === "quote_not_found" && missing.error.retryable === false,
      JSON.stringify(missing.error)
    )
  })

  await check("quote refuses unknown codes with every test's state aligned in details.tests", async (c) => {
    const refused = await refusal("quote", {
      patient: { ...PATIENT, email: "codes.e2e@example.com" },
      tests: [{ quest: "5224" }, { quest: "zz9999" }, {}],
      radius_miles: 10
    })

    await save("quote-unknown-codes.json", refused)
    const states = refused.error.details.tests as Array<{ status: string; lab?: string }>
    c.expect(refused.error.code === "unknown_test_code", JSON.stringify(refused.error))
    c.expect(
      states.length === 3 &&
        states[0]!.status === "ok" &&
        states[1]!.status === "unknown_code" &&
        states[1]!.lab === "quest" &&
        states[2]!.status === "unknown_code",
      JSON.stringify(states)
    )
  })

  // Labcorp's adult blood lead test asks its purpose and type with the order (ask on order entry); our orders carry
  // no answers, so Junction would refuse the order after the patient paid.
  await check("a test whose lab requires answers: search_tests lists the questions, quote refuses it", async (c) => {
    const found = await answer("search_tests", { tests: ["007625"], state: "TX" })
    await save("search-tests-required-questions.json", found)
    const version = found.results[0]?.matches[0]?.labs.labcorp?.find((v: Json) => v.code === "007625")
    c.expect(version?.required_questions?.length > 0, `no required_questions: ${JSON.stringify(version)}`)

    const refused = await refusal("quote", {
      patient: { ...PATIENT, email: "answers.e2e@example.com" },
      tests: [{ quest: "5224" }, { labcorp: "007625" }],
      radius_miles: 10
    })

    await save("quote-needs-answers.json", refused)
    const states = refused.error.details.tests as Array<{ status: string; lab?: string }>
    c.expect(refused.error.code === "test_needs_answers", JSON.stringify(refused.error))
    c.expect(
      states[0]?.status === "ok" && states[1]?.status === "needs_answers" && states[1]?.lab === "labcorp",
      JSON.stringify(states)
    )
    c.note(version?.required_questions?.join("; ") ?? "")
  })

  await check("find_slots lists bookable centers with open times near 78701", async (c) => {
    const slots = await answer("find_slots", { zip: "78701", radius_miles: 10, times_per_site: 3 })
    await save("find-slots-78701.json", slots)
    const counts = slots.labs.map((l: Json) => `${l.lab} ${l.sites.length} sites`)
    c.expect(slots.next === undefined, "find_slots answered next")
    c.expect(
      slots.labs.some((l: Json) => l.sites.length > 0 && l.sites[0].times.length > 0),
      "no open times"
    )
    c.note(counts.join(", "))
  })

  await check("find_slots in Arizona lists Labcorp's centers and none of Quest's (Sonora Quest's there)", async (c) => {
    const slots = await answer("find_slots", { zip: "85004", radius_miles: 25, times_per_site: 1 })
    await save("find-slots-85004.json", slots)
    const sites = (lab: string) => slots.labs.find((l: Json) => l.lab === lab)?.sites.length ?? 0
    c.expect(sites("labcorp") > 0 && sites("quest") === 0, `labcorp ${sites("labcorp")}, quest ${sites("quest")}`)
    c.note(`labcorp ${sites("labcorp")} sites, quest ${sites("quest")}`)
  })

  await check(
    "a quote for tests both labs run defaults to the cheaper lab with a nearby slot and shows the other's total",
    async (c) => {
      quoted = await answer("quote", { patient: PATIENT, tests, radius_miles: 10 })
      await save("quote-tx.json", quoted)
      quoteId = quoted.quote_id
      const labs = quoted.labs as Array<{ lab: string; card_cents: number; wallet_cents: number; nearby_slot: boolean }>
      c.expect(labs.length === 2, `offered labs: ${labs.map((l) => l.lab).join(", ")}`)
      const nearby = labs.filter((l) => l.nearby_slot).toSorted((a, b) => a.card_cents - b.card_cents)
      c.expect(nearby.length > 0, "no lab has a nearby slot")
      c.expect(quoted.lab === nearby[0]!.lab, `chose ${quoted.lab}, the cheapest nearby is ${nearby[0]!.lab}`)
      c.expect(
        quoted.lab_choice.reason === "cheapest_with_nearby_time",
        `lab_choice ${JSON.stringify(quoted.lab_choice)}`
      )
      c.expect(quoted.not_offered.length === 0, `not_offered ${JSON.stringify(quoted.not_offered)}`)
      c.expect(
        quoted.pricing.state === "TX" && quoted.pricing.state_source === "address",
        `pricing ${JSON.stringify(quoted.pricing)}`
      )
      c.expect(
        quoted.next?.map((n: Json) => n.tool).join() === "handoff,get_order" &&
          quoted.next.every((n: Json) => n.args.quote_id === quoted.quote_id),
        `next ${JSON.stringify(quoted.next)}`
      )

      for (const lab of labs) {
        const expected = card(
          await estimate(
            tests.map((t) => t[lab.lab as "quest" | "labcorp"]),
            "TX"
          )
        )

        c.expect(lab.card_cents === expected, `${lab.lab}: card ${lab.card_cents}, expected ${expected}`)
        c.expect(lab.wallet_cents === wallet(expected), `${lab.lab}: wallet ${lab.wallet_cents}`)
      }

      for (const lab of labs) {
        const parts =
          searched.order_fees[lab.lab]!.card_cents +
          tests.reduce((sum, t) => {
            const code = t[lab.lab as "quest" | "labcorp"]

            const match = searched.results
              .flatMap((r) => r.matches)
              .find((m) => version(m, lab.lab as "quest" | "labcorp", code))

            return sum + version(match!, lab.lab as "quest" | "labcorp", code)!.price!.card_cents
          }, 0)

        c.expect(
          Math.abs(parts - lab.card_cents) <= tests.length,
          `${lab.lab}: search_tests' parts (each test's price plus the lab's fees) ${parts}¢, quote ${lab.card_cents}¢`
        )
      }

      const other = labs.find((l) => l.lab !== quoted.lab)!
      facts.push(
        `TX quote ${quoteId}: ${labs.map((l) => `${l.lab} card $${(l.card_cents / 100).toFixed(2)} / wallet $${(l.wallet_cents / 100).toFixed(2)}`).join("; ")} → chose ${quoted.lab}`
      )
      c.note(`chose ${quoted.lab} at ${quoted.price.card}; ${other.lab} is $${(other.card_cents / 100).toFixed(2)}`)
    }
  )

  await check("quote with lab switches labs and re-prices, keeping the quote", async (c) => {
    const other = (quoted.labs as Array<{ lab: string; card_cents: number }>).find((l) => l.lab !== quoted.lab)!
    const switched = await answer("quote", { quote_id: quoteId, lab: other.lab })
    await save("quote-tx-switched.json", switched)
    c.expect(switched.quote_id === quoteId, "a new quote was made")
    c.expect(switched.lab === other.lab, `lab ${switched.lab}`)
    c.expect(
      switched.price.card_cents === other.card_cents,
      `card ${switched.price.card_cents}, expected ${other.card_cents}`
    )
    c.expect(switched.price.card_cents !== quoted.price.card_cents, "the price didn't change")
    c.expect(switched.lab_choice.reason === "requested", `lab_choice ${JSON.stringify(switched.lab_choice)}`)
    const back = await answer("quote", { quote_id: quoteId, lab: quoted.lab })
    c.expect(back.price.card_cents === quoted.price.card_cents, "switching back didn't restore the price")
    const kept = await answer("quote", { quote_id: quoteId, radius_miles: 10 })
    c.expect(
      kept.lab === quoted.lab && kept.lab_choice.reason === "kept",
      `revision: ${kept.lab} ${JSON.stringify(kept.lab_choice)}`
    )
    facts.push(
      `Lab switch: ${quoted.lab} ${quoted.price.card} → ${other.lab} ${switched.price.card} → back ${back.price.card}`
    )
  })

  await check(
    "a time that isn't open is slot_unavailable, with the nearest open times and a next that sets one",
    async (c) => {
      const slots = await answer("find_slots", { zip: "78701", radius_miles: 10, lab: quoted.lab, times_per_site: 1 })
      const site = slots.labs[0].sites[0]

      const refused = await refusal("quote", {
        quote_id: quoteId,
        slot: { lab: quoted.lab, site_code: site.site_code, booking_key: "gone" }
      })

      await save("quote-slot-unavailable.json", refused)
      const open = refused.error.details.open_times as Array<Json>
      c.expect(
        refused.error.code === "slot_unavailable" && refused.error.retryable === false,
        JSON.stringify(refused.error)
      )
      c.expect(
        open.length > 0 &&
          open.length <= 3 &&
          open[0].site_code === site.site_code &&
          typeof open[0].local === "string",
        `open_times ${JSON.stringify(open)}`
      )
      const next = refused.next?.[0]
      c.expect(
        next?.tool === "quote" &&
          next.args?.quote_id === quoteId &&
          next.args?.slot?.booking_key === open[0].booking_key,
        `next ${JSON.stringify(refused.next)}`
      )
      facts.push(`slot_unavailable: ${refused.text} next: ${next?.why}`)
    }
  )

  await check(
    "a test only Quest runs: Labcorp is not_offered (missing_tests), and asking for it is lab_not_offered",
    async (c) => {
      const questOnly = await answer("quote", {
        patient: { ...PATIENT, email: "quest-only.e2e@example.com" },
        tests: [{ quest: "5224" }],
        radius_miles: 10
      })

      await save("quote-quest-only.json", questOnly)
      c.expect(questOnly.lab === "quest", `lab ${questOnly.lab}`)
      c.expect(
        ["cheapest_with_nearby_time", "cheapest"].includes(questOnly.lab_choice.reason),
        `lab_choice ${JSON.stringify(questOnly.lab_choice)}`
      )
      c.expect(
        questOnly.not_offered.length === 1 &&
          questOnly.not_offered[0].lab === "labcorp" &&
          questOnly.not_offered[0].reason === "missing_tests" &&
          questOnly.not_offered[0].tests[0] === "Apolipoprotein B",
        `not_offered ${JSON.stringify(questOnly.not_offered)}`
      )
      const refused = await refusal("quote", { quote_id: questOnly.quote_id, lab: "labcorp" })
      c.expect(
        refused.error.code === "lab_not_offered" &&
          refused.error.details.lab === "labcorp" &&
          refused.error.details.missing[0] === "Apolipoprotein B",
        JSON.stringify(refused.error)
      )
      facts.push(`Quest-only quote: not_offered ${JSON.stringify(questOnly.not_offered)}; labcorp → ${refused.text}`)
    }
  )

  let txLink = ""

  await check("the quote emails the patient a consent link", async (c) => {
    const mail = await consentEmail(quoteId)
    await save("consent-email-tx.txt", mail.text)

    if (mail.html) await save("consent-email-tx.html", mail.html)
    txLink = linkIn(mail.text)
    c.expect(
      mail.text.includes("Ada") && mail.text.includes("Apolipoprotein B"),
      "the email doesn't name the patient and tests"
    )
    c.note(`captured ${mail.file}`)
  })

  await check("a slot picked on the handoff page (bloodwork-site's SlotPicker) shows in get_order", async (c) => {
    const handed = await answer("handoff", { quote_id: quoteId })
    c.expect(handed.url === `${BASE}/q/${quoteId}`, `handoff url ${handed.url}`)
    c.expect(handed.next === undefined, "handoff answered next")
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } })
    await page.goto(handed.url)
    await shot(page, "page-handoff-no-token.png")
    c.expect(
      (await page.textContent("body"))?.includes("open the link we emailed"),
      "without the token the page doesn't ask for the emailed link"
    )
    const time = page.locator('#time [role="radio"]').nth(1)
    await time.waitFor()
    const label = (await time.getAttribute("aria-label")) ?? ""
    await time.click()
    const saved = page.waitForResponse((r) => r.url().endsWith("/slot") && r.request().method() === "POST")
    await page.getByRole("button", { name: "Choose this time" }).click()
    c.expect((await saved).status() === 200, "picking the time wasn't saved")
    c.expect((await page.locator('#time [role="radio"][aria-checked="true"]').count()) === 1, "no time shows selected")
    await shot(page, "page-slot-picked.png")
    await page.close()
    const order = await answer("get_order", { quote_id: quoteId })
    await save("get-order-after-slot.json", order)
    c.expect(
      Boolean(order.slot) && label.includes(order.slot.site_name),
      `get_order slot ${JSON.stringify(order.slot)}, picked ${label}`
    )
    c.expect(order.lab_choice.reason === "slot", `lab_choice ${JSON.stringify(order.lab_choice)}`)
    facts.push(
      `Page slot: ${label} at ${order.slot.site_name}, ${order.slot.address.line1} (${order.slot.local}) → get_order`
    )
    c.note(order.slot.local)
  })

  await check("the page sends test additions to the agent", async (c) => {
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } })
    await page.goto(`${BASE}/q/${quoteId}`)
    const line = (await page.locator("#add-test").textContent())?.trim()
    c.expect(
      line === "Want to add a test? Ask your agent to update this quote.",
      `#add-test says ${JSON.stringify(line)}`
    )
    c.expect((await page.locator('input[type="search"]').count()) === 0, "the page still has a test search")
    await shot(page, "page-tests.png")
    await page.close()
  })

  await check(
    "following the consent link and accepting shows as accepted in get_order (Texas: results ticked)",
    async (c) => {
      const page = await browser.newPage({ viewport: { width: 420, height: 900 } })
      await page.goto(txLink)
      const verified = await answer("get_order", { quote_id: quoteId })
      c.expect(verified.consent.email_verified === true, "opening the link didn't verify the email")
      c.expect(verified.consent.given === false, "consent was given before the form")
      const results = page.locator('input[name="results"]')
      c.expect(await results.isChecked(), "the results box isn't ticked for a Texas address")
      await shot(page, "page-consent-tx.png")

      for (const name of ["hipaa-authorization", "telehealth-informed-consent", "terms-of-use"]) {
        await page.check(`input[name="${name}"]`)
      }

      await page.getByRole("button", { name: "Give consent" }).click()
      await page.waitForSelector("#consent-status")
      await shot(page, "page-consented-tx.png")
      await page.close()
      const order = await answer("get_order", { quote_id: quoteId })
      await save("get-order-consented.json", order)
      c.expect(order.consent.given === true && order.status === "consented", `consent ${JSON.stringify(order.consent)}`)
      c.expect(order.consent.results_opt_in === true, "results_opt_in isn't true")
      c.expect(
        order.next?.at(-1)?.tool === "handoff" &&
          order.next.length <= 2 &&
          order.next.every((n: Json) => ["order", "handoff"].includes(n.tool)),
        `consented with a time, next is more than paying (order or handoff): ${JSON.stringify(order.next)}`
      )
      facts.push(
        `Consent: ${order.status} at ${order.consent.consented_at}, results_opt_in ${order.consent.results_opt_in}`
      )
    }
  )

  await check("every change appended quote.updated, and consent appended consent.given, in order", async (c) => {
    const events = await d1<{ seq: number; type: string; data: string }>(
      "SELECT seq, type, data FROM quote_events WHERE quote_id = ? ORDER BY seq",
      quoteId
    )

    await save(
      "quote-events-tx.json",
      events.map((e) => ({ ...e, data: JSON.parse(e.data) }))
    )
    const types = events.map((e) => e.type)
    c.expect(
      events.every((e, i) => e.seq === i + 1),
      `seqs ${events.map((e) => e.seq).join(",")}`
    )
    c.expect(types[0] === "quote.updated" && types.includes("consent.given"), `types ${types.join(", ")}`)
    c.expect(
      types.filter((t) => t === "quote.updated").length >= 7,
      `${types.length} events, not created, two lab switches, the slot, the test, the email verified, then consent and its update: ${types.join(", ")}`
    )
    const last = JSON.parse(events.at(-1)!.data)
    c.expect(last.by === "patient" && last.quote.consent.given === true, "the last update doesn't show the consent")
    c.note(types.join(" → "))
  })

  await check("a Washington address starts the results box unticked", async (c) => {
    const wa = await answer("quote", { patient: WA_PATIENT, tests: [tests[0]!], radius_miles: 10 })
    await save("quote-wa.json", wa)
    const mail = await consentEmail(wa.quote_id)
    await save("consent-email-wa.txt", mail.text)
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } })
    await page.goto(linkIn(mail.text))
    c.expect(!(await page.locator('input[name="results"]').isChecked()), "the results box is ticked for Washington")
    await shot(page, "page-consent-wa.png")
    await page.close()
    facts.push(`WA quote ${wa.quote_id}: ${wa.lab} ${wa.price.card}; results box unticked`)
  })

  await check("a quote for a 17-year-old is refused", async (c) => {
    const today = new Date()
    const dob = `${today.getUTCFullYear() - 17}-${String(today.getUTCMonth() + 1).padStart(2, "0")}-${String(today.getUTCDate()).padStart(2, "0")}`
    const result = await call("quote", { patient: { ...PATIENT, dob, email: "teen.e2e@example.com" }, tests })
    c.expect(result.isError === true, "the quote wasn't refused")
    c.expect(result.content[0]?.text?.includes("18"), `refusal: ${result.content[0]?.text}`)
    c.expect(
      (result.structuredContent as Json).error.code === "patient_underage",
      JSON.stringify(result.structuredContent)
    )
    facts.push(`Under 18 (dob ${dob}): ${result.content[0]?.text}`)
  })

  await check(
    "quote refuses an address in New York, New Jersey or Rhode Island, and find_slots a ZIP there",
    async (c) => {
      const addresses = [
        { line1: "350 5th Ave", city: "New York", state: "NY", zip: "10118" },
        { line1: "1 Market St", city: "Camden", state: "NJ", zip: "08102" },
        { line1: "1 Exchange Ter", city: "Providence", state: "RI", zip: "02903" }
      ]

      for (const address of addresses) {
        const result = await call("quote", {
          patient: { ...PATIENT, address, email: `${address.state.toLowerCase()}.e2e@example.com` },
          tests
        })

        const text = result.content[0]?.text ?? ""
        const error = (result.structuredContent as Json | undefined)?.error
        c.expect(result.isError === true, `the ${address.state} quote wasn't refused`)
        c.expect(text.includes("can't order tests in New York, New Jersey or Rhode Island"), text)
        c.expect(error?.code === "unserved_state" && error.details.state === address.state, JSON.stringify(error))
        facts.push(`${address.state} address: ${text}`)

        const slots = await call("find_slots", { zip: address.zip })
        c.expect(slots.isError === true, `find_slots near ${address.zip} wasn't refused`)
        facts.push(`find_slots ${address.zip}: ${slots.content[0]?.text}`)
      }
    }
  )

  await check(
    "an agent's change that raises a consented quote's price withdraws consent and emails again",
    async (c) => {
      const before = await answer("get_order", { quote_id: quoteId })
      c.expect(before.consent.given === true, `not consented before: ${JSON.stringify(before.consent)}`)
      const pricier = (quoted.labs as Array<{ lab: string; card_cents: number }>).find((l) => l.lab !== before.lab)!
      const raised = await answer("quote", { quote_id: quoteId, lab: pricier.lab })
      await save("quote-raised-after-consent.json", raised)
      c.expect(raised.price.card_cents > before.price.card_cents, `${before.price.card} → ${raised.price.card}`)
      c.expect(typeof raised.consent_email === "string", `no consent email: ${JSON.stringify(raised).slice(0, 200)}`)
      const after = await answer("get_order", { quote_id: quoteId })
      c.expect(after.consent.given === false, `consent kept at the higher price: ${JSON.stringify(after.consent)}`)

      const reconsent = await capturedEmails(
        `now costs ${raised.price.card}, up from ${before.price.card}.`,
        `/q/${quoteId}?t=`
      )

      await save("reconsent-email.txt", reconsent[0] ?? "")
      c.expect(reconsent.length === 1, `${reconsent.length} re-consent emails`)
      facts.push(`Raised after consent: ${before.price.card} → ${raised.price.card}, consent withdrawn, emailed again`)
    }
  )

  await check("the hourly cron emails one nudge 3 hours before an unconsented quote expires", async (c) => {
    const view = await answer("get_order", { quote_id: quoteId })
    const expires = Date.parse(view.expires_at)
    await cron(BASE, expires - 3 * 3_600_000)
    await cron(BASE, expires - 2 * 3_600_000)
    const nudges = await capturedEmails("Your blood test quote expires in 3 hours.", `/q/${quoteId}?t=`)
    await save("expiring-email.txt", nudges[0] ?? "")
    c.expect(nudges.length === 1, `${nudges.length} nudges`)
    facts.push(`Expiring: one nudge for ${quoteId}, 3 hours before ${view.expires_at}`)
  })
  await shapesChecked(shapes)
} finally {
  await browser.close()
  await save("mcp-transcript.json", transcript)
  stop()
}

await finish("What happened")
