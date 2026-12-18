# bloodwork.sh

[![check](https://github.com/bot-boyz/bloodwork.sh/actions/workflows/check.yml/badge.svg)](https://github.com/bot-boyz/bloodwork.sh/actions/workflows/check.yml)

Your agent orders your blood test. Tell it "test my ApoB" and it finds the test at Quest or Labcorp, quotes it, books
a draw near you and pays, by card checkout or from its own wallet over MPP or x402. You give consent from a link in
your email, and the results come back to you (and to your agent, if you say so).

[bloodwork.sh](https://bloodwork.sh) runs in **sandbox mode, on purpose**. It's a working demo: every order goes
through the whole flow (quote, emailed consent, payment, booking, results) on [Junction](https://junction.com)'s test
lab, so no draw is booked and no money moves. Cards take 4242 4242 4242 4242. A wallet pays $0.01 on testnet for any
order. I'm not staying in this market (healthcare turned out more enterprise and longer-horizon than I expected), so
the code is published as it ran.

The homepage has a 1:44 video of how it's built: an agent ordering a test, cut with the code behind each step.

## Try it

Add the MCP server to your agent: `https://mcp.bloodwork.sh` (streamable HTTP at the root, no sign-in), or paste
the setup prompt from [bloodwork.sh](https://bloodwork.sh) into it. Then ask it for a test, with a US ZIP code. For people 18 and over, in every state except New York, New Jersey and
Rhode Island.

## How it's built

Effect (v4) and Cloudflare throughout, declared with [alchemy](https://alchemy.run) and tested end to end against
sandboxes.

- **One Worker** serves the site on `bloodwork.sh` and the MCP server at the root of `mcp.bloodwork.sh`
  (`apps/bloodwork/src/index.ts` routes by host). The site is a TanStack Start app built into that Worker by Vite.
- **The MCP server** (`apps/bloodwork/src/mcp.ts`) is stateless MCP 2026-07-28: `search_tests`, `find_slots`,
  `quote`, `handoff`, `order`, `get_order` and the rest. Every tool declares an output schema. A refusal is a
  structured `isError` result with a code, guidance and whether it's retryable. `find_slots`, `quote`, `handoff` and
  `get_order` carry an MCP App: a slot picker with a map, and a quote card that follows consent and payment.
- **Payments.** A card goes through Stripe's Embedded Checkout on the quote page. A wallet pays the `order` tool
  itself over MPP (Tempo) or x402 (USDC on Base), through
  [effect-monetization](https://github.com/shrugs/effect-monetization)'s paywall (`packages/payments`). The payment
  is taken before the order is placed. If the order then fails, a card payment is refunded automatically; a wallet
  payment is recorded as an incident and sent back by hand.
- **Every order is a durable workflow** (`apps/bloodwork/src/orderWorkflow*.ts`) on Effect Cluster over Durable
  Objects. Junction's webhooks signal it, and its compensation refunds a payment when Junction refuses the order.
- **Consent** is the person's, on a page reached from an emailed, signed link; the agent can't give it. The
  person's orders page has no account: it's found by an HMAC of their email.
- **Agent-readable site.** Every page has a markdown twin by content negotiation, plus `llms.txt`, `llms-full.txt`,
  `ai.txt` and an AI Catalog. The test pages are built from a snapshot of Junction's catalog.
- **D1** holds quotes and orders (results are read live from Junction, never stored), **R2** the picker's map tiles and
  the homepage video, and **Email Sending** sends every patient email from `hello@`.

| Path                           | What                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------- |
| `apps/bloodwork`               | The Worker: MCP server, quotes, orders, payments, webhooks, emails; the alchemy stack               |
| `apps/bloodwork-site`          | The site (TanStack Start), built into the Worker; the MCP App's widget                              |
| `apps/bloodwork-video`         | The portfolio video, in Remotion                                                                    |
| `apps/agent-sandbox`           | Cloudflare Sandboxes the agent e2e runs agents in                                                   |
| `packages/payments`            | MPP and x402 rails (effect-monetization)                                                            |
| `packages/mcp-legacy`          | Older MCP clients (SDK 1.x, codex-cli) on the stateless server                                      |
| `packages/mcp-feedback`        | `submit_feedback`, the tool agents report problems through                                          |
| `packages/cold-start`          | Holds requests while the Effect layer builds in a new isolate                                       |
| `packages/chatgpt-plugin-mock` | A stand-in for ChatGPT as an MCP Apps host, for the widget's e2e                                    |
| `e2e/`                         | The end-to-end suites                                                                               |

Each app has a `CLAUDE.md` with the details: rules, the Junction client, the MCP response format, the order
workflow, emails and the e2es.

## Run it locally

You need Bun 1.4.5 and Node 24 (`.tool-versions`), a Cloudflare account signed in to alchemy, a
[Junction](https://junction.com) sandbox API key and a Stripe test-mode account. There's no mock lab: the Junction
sandbox is the lab.

```sh
bun install
cp .env.example .env   # fill in the Junction sandbox key and Stripe test keys
bun run dev            # the site on http://localhost:8710, the MCP server on http://mcp.localhost:8710
```

`bun install` points git's hooks at `.githooks`, whose pre-commit runs `bun run check` (format, oxlint with the
vendored anti-slop rules and React Doctor, and `debt.md`, the ledger of every type and lint escape), `bun run
typecheck` and `bun run typecheck:effect`.

The e2es start their own stack and write every artifact to `.e2e/<timestamp>/`:

- `bun run e2e`: email, site, quotes, orders, export, widget and results, on one stack.
- `bun run e2e:payments`: the payment rails for real, on testnet and Stripe's test mode.
- `bun run e2e:all`: all of those plus the Junction client and the cluster's crash recovery.
- `bun e2e/bloodwork-site.ts`: the site alone, from its standalone build.
- `bun run e2e:prod`: the deployed site and MCP server, read only, after a deploy.

Agents in real hosts (`e2e/bloodwork-hosts.ts`, `e2e/bloodwork-agents.ts`) run by hand, since they spend model
tokens. `apps/bloodwork/CLAUDE.md` says what each one needs.

## Deploy your own

`bun run plan` shows what a deploy would change, and `bun run deploy` deploys the `prod` stage with `.env.prod`. The
names are bloodwork.sh's. A copy on another domain changes:

- `STAGES`, `SENDERS` and the testnet `WALLET` in `apps/bloodwork/bindings.ts`, and `SENDER` in `src/email.ts`
- the production-only DNS records in `apps/bloodwork/alchemy.run.ts` (Junction's SendGrid records, the MCP Registry
  proof and its zone id) and the dev tunnel's zone in `tunnel.run.ts`
- `ORIGIN` and `MCP_URL` in `apps/bloodwork-site/src/content.ts`, and `apps/bloodwork/server.json`

## Licenses

MIT (`LICENSE`), except what's vendored:

- IBM Plex is under the SIL Open Font License (`apps/bloodwork-site/brand/fonts/OFL.txt`).
- The Hairline figure kernel is Lucas Marques's, MIT (`apps/bloodwork-site/src/figures/hairline/LICENSE`).
- The anti-slop oxlint rules are Dillon Mulroy's, MIT (`tools/oxlint/anti-slop/LICENSE`).
- The UI primitives in `apps/bloodwork-site/src/mdxcn/ui` come from shadcn/ui, MIT (`LICENSE` there).
- The agent logos (`apps/bloodwork-site/src/logos/`) are their owners' trademarks, used to say what works with
  bloodwork.sh (`sources.ts` lists each one's terms).
- The video uses Remotion, which has its own license: free for individuals and companies of up to 3 people
  ([remotion.dev/docs/license](https://www.remotion.dev/docs/license)).

The guides and comparison pages are examples of what the site would publish if it sold tests, and say so. They quote
competitors' prices on the day each source was read, so they go stale.
