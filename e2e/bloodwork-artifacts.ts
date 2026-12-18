// What the bloodwork e2es that run on the harness's checks (bloodwork-junction, bloodwork-quotes) share: a folder of
// artifacts under .e2e/<timestamp>/, the facts a run reports, and its summary.md; and, for those that need the app
// (bloodwork-quotes, bloodwork-orders, bloodwork-results), its dev stack; and, for bloodwork-orders and
// bloodwork-results, the MCP client, the dev mail capture and the local D1; and for every suite that calls the tools,
// `mcpShapes`: each tool result checked against the tool's advertised outputSchema and the wording rules, with one
// sample per tool and error code written to .e2e/<timestamp>/bloodwork-mcp-shapes/.
import { Database } from "bun:sqlite"
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv"
import { check, type Json, OUT, reachable, results } from "./harness.ts"
import { clearSandboxUsers } from "./junctionSandbox.ts"
import { spawnOwned } from "./owned.ts"
import { stripeFor } from "./stripe.ts"

const REPO = resolve(import.meta.dirname, "..")

/** The dev stack's port (apps/bloodwork's bindings.ts). */
export const DEV_PORT = 8710

/** The stage the e2es start. */
const STAGE = "dev-bloodwork"

const BASE = `http://localhost:${DEV_PORT}`

const MCP_HOST = `mcp.localhost:${DEV_PORT}`

/** What any wallet order costs in sandbox mode, on testnet (apps/bloodwork's src/payment.ts). */
export const SANDBOX_CHARGE_CENTS = 1

/** Where `alchemy dev` writes sent mail. */
export const MAIL = resolve(REPO, ".alchemy/local/email")

/** Every captured email's text that includes each of `needles`, as written now (no waiting). */
export const capturedEmails = async (...needles: ReadonlyArray<string>) => {
  const dir = `${MAIL}/text`
  const texts = await Promise.all((await readdir(dir).catch(() => [])).map((f) => readFile(`${dir}/${f}`, "utf8")))

  return texts.filter((t) => needles.every((n) => t.includes(n)))
}

/** Runs the Worker's hourly cron as if at `time` (ms). */
export const cron = async (base: string, time: number) => {
  const response = await fetch(`${base}/cdn-cgi/handler/scheduled?time=${time}`)

  if (!response.ok) throw new Error(`scheduled: ${response.status} ${await response.text()}`)
}

/**
 * Pays a consented quote through the dev seam (`POST /dev/orders/<id>/pay`, src/index.ts), which settles it as a
 * wallet payment or Checkout would, so only e2e/bloodwork-payments.ts pays for real. A card payment is a real
 * test-mode PaymentIntent for `cardCents` (the quote's net card price), so refunds go through Stripe.
 */
export const devPay = async (quoteId: string, rail: "mpp" | "card", cardCents?: number) => {
  let intent = ""

  if (rail === "card") {
    intent = (
      await stripeFor("BLOODWORK").api("POST", "payment_intents", {
        amount: cardCents,
        currency: "usd",
        payment_method: "pm_card_visa",
        payment_method_types: ["card"],
        confirm: true
      })
    ).id
  }

  const response = await fetch(`${BASE}/dev/orders/${quoteId}/pay?rail=${rail}${intent ? `&intent=${intent}` : ""}`, {
    method: "POST"
  })

  if (!response.ok) throw new Error(`dev pay ${quoteId}: ${response.status} ${await response.text()}`)

  return (await response.json()) as { status: string; payment_id: string }
}

const MARK = { pass: "✓", fail: "✗", skip: "-" } as const

/**
 * The run's artifacts folder, `.e2e/<timestamp>/<name>/`: `facts` is what the run found, for the summary; `save` writes
 * an artifact (bytes and text as they are, anything else as JSON); `finish` writes summary.md (the checks, `intro`, the
 * facts under `heading`, the artifacts) and exits 0 or 1.
 */
export const artifacts = async (name: string) => {
  const dir = `${OUT}/${name}`
  const saved: Array<string> = []
  const facts: Array<string> = []

  await mkdir(dir, { recursive: true })

  return {
    dir,
    facts,
    save: async (file: string, data: unknown) => {
      await writeFile(
        `${dir}/${file}`,
        data instanceof Uint8Array || typeof data === "string" ? data : `${JSON.stringify(data, null, 2)}\n`
      )
      saved.push(file)
    },
    finish: async (heading: string, intro: ReadonlyArray<string> = []): Promise<never> => {
      const failed = results.filter((r) => r.status === "fail")

      await writeFile(
        `${dir}/summary.md`,
        [
          `# ${name} ${failed.length === 0 ? "passed" : "FAILED"}: ${results.length - failed.length}/${results.length} checks`,
          "",
          ...intro,
          ...results.map((r) => `- ${MARK[r.status]} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`),
          "",
          `## ${heading}`,
          "",
          ...facts.map((f) => `- ${f}`),
          "",
          "## Artifacts",
          "",
          ...saved.map((f) => `- [${f}](${f})`),
          ""
        ].join("\n")
      )

      console.log(`\n${dir}/summary.md`)

      return process.exit(failed.length === 0 ? 0 : 1)
    }
  }
}

/**
 * Clears Junction's sandbox users (junctionSandbox.ts: it holds 50, and each ordered quote makes one) unless the runner
 * (e2e/bloodwork.ts) already has, then starts this app's `alchemy dev` on its stage unless its port answers, with `env`
 * added (e2e/bloodwork-hosts.ts: `BLOODWORK_TUNNEL=true`); resolves once it's done and settled (a fresh stack can
 * reset its first requests).
 */
export const startStack = async (env: Readonly<Record<string, string>> = {}) => {
  if (!process.env.BLOODWORK_SANDBOX_CLEARED)
    console.log(`junction sandbox: ${await clearSandboxUsers()} users cleared`)

  if (await reachable(`${BASE}/`)) return () => {}

  const stack = spawnOwned("bun", ["alchemy", "dev", "-c", "apps/bloodwork/alchemy.run.ts", "--stage", STAGE], {
    cwd: REPO,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"]
  })

  const stop = () => {
    if (stack.pid) process.kill(-stack.pid, "SIGTERM")
  }

  await new Promise<void>((done, fail) => {
    let tail = ""
    const timer = setTimeout(() => fail(new Error(`alchemy dev wasn't done within 3 minutes:\n${tail}`)), 180_000)

    const read = (chunk: Buffer) => {
      tail = (tail + chunk.toString()).slice(-4096)

      if (tail.includes("Done: ")) {
        clearTimeout(timer)
        done()
      }
    }

    stack.stdout?.on("data", read)
    stack.stderr?.on("data", read)
    stack.once("exit", (code) => fail(new Error(`alchemy dev exited (${code}):\n${tail}`)))
  }).catch((error: unknown) => {
    stop()
    throw error
  })
  await Bun.sleep(3000)

  return stop
}

export type RpcError = { code: number; message: string; data?: Json }

export const isPdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-"

/**
 * Rows from alchemy dev's local D1 database for bloodwork (read-only): the one that has the table and rows (the others,
 * without the table, throw and are skipped). So ask for rows, never count(*): a count is a row in every database.
 */
export const d1 = async <T>(query: string, ...params: Array<string>): Promise<Array<T>> => {
  const dir = resolve(REPO, ".alchemy/local/d1/cloudflare-runtime-D1DatabaseObject")

  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sqlite"))) {
    const db = new Database(`${dir}/${file}`, { readonly: true })

    try {
      const rows = db.query(query).all(...params) as Array<T>

      if (rows.length > 0) return rows
    } catch {
    } finally {
      db.close()
    }
  }

  return []
}

/** Words a tool result's guidance, reasons and `next` leave out: they state facts and options, not commands. */
const IMPERATIVE = /\b(must|never|always|do not|you should|only use)\b/i

/** The prose a tool result authors for the agent: `next[].why`, the error's message and guidance, every `reason`. */
const prose = (content: Json): Array<string> => [
  ...(content.next ?? []).map((n: Json) => n.why),
  ...(content.error ? [content.error.message, content.error.guidance] : []),
  ...(content.results ?? []).flatMap((r: Json) => (typeof r.reason === "string" ? [r.reason] : [])),
  ...(content.error?.details?.tests ?? []).flatMap((t: Json) => (typeof t.reason === "string" ? [t.reason] : []))
]

/**
 * Checks every tools/call answer against the tool's advertised outputSchema (with the MCP SDK's own validator, as a
 * client would) and greps its prose for imperatives; saves the first answer per tool, and per error code, to
 * bloodwork-mcp-shapes/. `problems` collects what failed; `counts` how many answers each tool had checked.
 *
 * `record` checks one tools/call answer of a tool. A JSON-RPC error (such as order's -32042) has no result to check, and
 * submit_feedback (mcp-feedback) declares no outputSchema. An error result carries `error.code`, except a refused x402
 * payment, which is x402's own error result (its PaymentRequired), as x402's MCP transport has it.
 */
export const mcpShapes = () => {
  const dir = `${OUT}/bloodwork-mcp-shapes`
  const problems: Array<string> = []
  const counts = new Map<string, number>()
  const saved = new Set<string>()
  const ajv = new AjvJsonSchemaValidator()
  let validators: Promise<Map<string, ReturnType<AjvJsonSchemaValidator["getValidator"]>>> | undefined

  const load = async () => {
    const response = await fetch(`${BASE}/`, {
      method: "POST",
      headers: {
        host: MCP_HOST,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/list"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": { name: "e2e", version: "0" }
          }
        }
      })
    })

    const listed = (await response.json()) as { result: { tools: Array<{ name: string; outputSchema?: Json }> } }

    await mkdir(dir, { recursive: true })

    return new Map(
      listed.result.tools.flatMap((tool) =>
        tool.outputSchema ? [[tool.name, ajv.getValidator(tool.outputSchema)] as const] : []
      )
    )
  }

  return {
    problems,
    counts,
    record: async (name: string, result: Json | undefined) => {
      if (!result) return
      validators ??= load()
      const validate = (await validators).get(name)

      if (!validate) return
      const content = result.structuredContent

      if (content === undefined) {
        problems.push(`${name}: no structuredContent`)

        return
      }

      const verdict = validate(content)

      if (!verdict.valid) problems.push(`${name}: ${verdict.errorMessage}`)

      const x402Refusal = name === "order" && content.x402Version === 2 && Array.isArray(content.accepts)

      if (result.isError === true && !x402Refusal && typeof content.error?.code !== "string") {
        problems.push(`${name}: an error result without error.code`)
      }

      for (const text of prose(content)) {
        if (typeof text === "string" && IMPERATIVE.test(text)) problems.push(`${name}: imperative wording "${text}"`)
      }

      counts.set(name, (counts.get(name) ?? 0) + 1)
      const file = result.isError ? `${name}.error-${content.error?.code}.json` : `${name}.json`

      if (!saved.has(file)) {
        saved.add(file)
        await writeFile(`${dir}/${file}`, `${JSON.stringify(content, null, 2)}\n`)
      }
    }
  }
}

/** The check a suite ends on: every tool answer it got matched its outputSchema and the wording rules. */
export const shapesChecked = (shapes: ReturnType<typeof mcpShapes>) =>
  check(
    "every tool result matches its tool's outputSchema, and its guidance, reasons and next state facts",
    async (c) => {
      c.expect(shapes.counts.size > 0, "no tool results were checked")
      c.expect(shapes.problems.length === 0, shapes.problems.join("; "))
      c.note([...shapes.counts].map(([tool, n]) => `${tool} ×${n}`).join(", "))
    }
  )

/**
 * An MCP client of the dev stack declaring `clientCapabilities`, with the waits a suite shares: `mailMs` for an email,
 * `untilMs` for anything else. Every tools/call answer goes through `shapes` (`mcpShapes`). `answer` is a tool's
 * structured answer (a refusal or a JSON-RPC error throws); `email` the newest captured email whose text includes a
 * needle, waiting up to `ms`.
 */
export const mcpClient = (options: {
  readonly clientCapabilities: Record<string, unknown>
  readonly mailMs: number
  readonly untilMs: number
}) => {
  const meta = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": options.clientCapabilities,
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
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params: { ...params, _meta: { ...(params._meta as Record<string, unknown> | undefined), ...meta } }
      })
    })

    const message = (await response.json()) as { result?: Json; error?: RpcError }
    transcript.push({ method, params, response: message })

    if (method === "tools/call") await shapes.record(String(params.name), message.result)

    return message
  }

  const answer = async (name: string, args: Record<string, unknown>, callMeta: Record<string, unknown> = {}) => {
    const message = await rpc("tools/call", { name, arguments: args, _meta: callMeta }, name)

    if (!message.result) throw new Error(`${name}: ${JSON.stringify(message.error)}`)

    if (message.result.isError) throw new Error(`${name} refused: ${message.result.content[0]?.text}`)

    return message.result.structuredContent
  }

  const email = async (needle: string, ms = options.mailMs) => {
    for (let waited = 0; waited < ms; waited += 500) {
      const files = await readdir(`${MAIL}/text`).catch(() => [])

      const found = await Promise.all(
        files.map(async (file) => ({
          file,
          text: await readFile(`${MAIL}/text/${file}`, "utf8"),
          mtime: (await stat(`${MAIL}/text/${file}`)).mtimeMs
        }))
      )

      const match = found.filter((f) => f.text.includes(needle)).toSorted((a, b) => b.mtime - a.mtime)[0]

      if (match) return match
      await Bun.sleep(500)
    }

    throw new Error(`no email containing ${needle}`)
  }

  const until = async <A>(what: string, probe: () => Promise<A | undefined>): Promise<A> => {
    const deadline = Date.now() + options.untilMs

    while (Date.now() < deadline) {
      const value = await probe().catch(() => undefined)

      if (value !== undefined) return value
      await Bun.sleep(1000)
    }

    throw new Error(`timed out waiting for ${what}`)
  }

  const orderStatus = (quoteId: string, status: string) =>
    until(`order ${quoteId} ${status}`, async () => {
      const got = await answer("get_order", { quote_id: quoteId })

      return got.order?.status === status ? got : undefined
    })

  return { transcript, rpc, answer, email, until, orderStatus, shapes }
}
