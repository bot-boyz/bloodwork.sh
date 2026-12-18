// The deployed bloodwork.sh, read only: the one e2e that leaves this machine. It checks what a deploy can break without
// placing an order: the pages and their headers, the MCP server's tools against Junction's sandbox, submit_feedback's
// write to the stack's Feedback database, the video, the Server Card and the webhooks' signature checks. Orders, consent
// and payments are the local suites' (they need dev seams and send email).
//
//   bun run e2e:prod
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { COMPARISONS } from "../apps/bloodwork-site/src/guides/list.ts"
import { check, type Json, report, section } from "./harness.ts"

const SITE = "https://bloodwork.sh"

const MCP = "https://mcp.bloodwork.sh"

const get = (path: string, init?: RequestInit) => fetch(`${SITE}${path}`, { redirect: "manual", ...init })

const text = (result: Json): string => result.content?.map((part: Json) => part.text ?? "").join("\n") ?? ""

section("site")

await check("the homepage is indexable and says it's a sandbox", async (c) => {
  const response = await get("/")
  const html = await response.text()
  c.expect(response.status === 200, `status ${response.status}`)
  c.expect(!response.headers.get("x-robots-tag")?.includes("noindex"), "the homepage is noindexed")
  c.expect(html.includes("Sandbox mode, on purpose."), "no sandbox notice")
})

await check("every other page is noindexed, and the about page leads with the demo", async (c) => {
  const response = await get("/about")
  const html = await response.text()
  c.expect(response.status === 200, `status ${response.status}`)
  c.expect(response.headers.get("x-robots-tag")?.includes("noindex"), "/about isn't noindexed")
  c.expect(html.includes("A sandbox demo of agent-ordered blood tests"), "/about doesn't lead with the demo")
})

await check("comparison pages say they're examples", async (c) => {
  const slug = COMPARISONS[0]!
  const html = (await (await get(`/compare/${slug}`)).text()).replaceAll("<!-- -->", "")
  c.expect(html.includes("This is an example comparison page."), `/compare/${slug} has no example banner`)
  c.note(`/compare/${slug}`)
})

await check("the legal drafts are gone", async (c) => {
  const response = await get("/legal/terms")
  c.expect(response.status === 404, `/legal/terms answers ${response.status}`)
})

await check("llms.txt sets up the MCP server and no skill", async (c) => {
  const llms = await (await get("/llms.txt")).text()
  c.expect(llms.includes("claude mcp add --transport http"), "llms.txt has no setup steps")
  c.expect(!llms.includes("skills add"), "llms.txt still installs the skill")
})

await check("the video answers a range request", async (c) => {
  const video = await get("/video/bloodwork.mp4", { headers: { range: "bytes=0-1023" } })
  await video.body?.cancel()
  c.expect(video.status === 206, `video: status ${video.status}`)
  const poster = await get("/video/bloodwork-poster.webp")
  await poster.body?.cancel()
  c.expect(poster.status === 200, `poster: status ${poster.status}`)
})

await check("unsigned webhooks are refused", async (c) => {
  for (const path of ["/webhooks/stripe", "/webhooks/junction"]) {
    const response = await get(path, { method: "POST", body: "{}", headers: { "content-type": "application/json" } })
    await response.body?.cancel()
    c.expect(response.status >= 400 && response.status < 500, `${path}: status ${response.status}`)
  }
})

section("mcp")

await check("opening the MCP URL goes to the homepage", async (c) => {
  const response = await fetch(MCP, { redirect: "manual" })
  c.expect(response.status === 302 && response.headers.get("location") === `${SITE}/`, `status ${response.status}`)
})

await check("the Server Card answers", async (c) => {
  const card = await (await fetch(`${MCP}/server-card`)).json()
  c.expect(card.name === "sh.bloodwork/mcp", `name ${card.name}`)
})

const client = new Client({ name: "bloodwork-e2e-prod", version: "1.0.0" })

await check("an MCP client connects and lists the tools", async (c) => {
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP)))
  const { tools } = await client.listTools()
  const names = tools.map((tool) => tool.name)

  for (const name of ["search_tests", "find_slots", "quote", "handoff", "order", "get_order", "submit_feedback"])
    c.expect(names.includes(name), `no ${name}: ${names.join(", ")}`)
  c.note(names.join(", "))
})

await check("search_tests prices ApoB in Texas", async (c) => {
  const result = await client.callTool({ name: "search_tests", arguments: { tests: ["apob"], state: "TX" } })
  c.expect(!result.isError, text(result))
  c.expect(/apo/i.test(text(result)), "no ApoB in the answer")
})

await check("find_slots lists Quest's times near 78701", async (c) => {
  const result = await client.callTool({ name: "find_slots", arguments: { zip: "78701", lab: "quest" } })
  c.expect(!result.isError, text(result))
})

await check("submit_feedback writes to the Feedback database", async (c) => {
  const result = await client.callTool({
    name: "submit_feedback",
    arguments: { message: "e2e:prod smoke check after a deploy; ignore.", kind: "bug" }
  })

  c.expect(!result.isError, text(result))
})

await client.close()

await report()
