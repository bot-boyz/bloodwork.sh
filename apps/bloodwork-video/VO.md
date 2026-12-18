# bloodwork.sh video: voice-over script

104 seconds at 30 fps, for an engineer watching. Scene times come from `src/timeline.ts` (`SCENES`); each line starts
half a second into its scene and ends half a second before the next. Read it at an easy pace, about two and a half
words a second.

Once it's recorded, put the file in `apps/bloodwork-video/public/`, set `VOICEOVER` in `src/timeline.ts` to its
name (e.g. `"voiceover.wav"`), and retime `SCENES` (and the three `CUES`) to where each line really lands.

The code on screen is read by `scripts/excerpts.ts` at render time (effect-monetization's from the version
packages/payments resolves, 0.10.0), so its line numbers are the real ones. The notes cite the same lines, as of
2026-12-05.

| # | scene | start | end | line |
| --- | --- | --- | --- | --- |
| 1 | hook | 0.5 | 8.5 | bloodwork.sh is an MCP server I built. An agent uses it to order a Quest or Labcorp blood test. |
| 2 | connect | 9.5 | 15.5 | Setup is one pasted line. The agent reads llms.txt and adds the server. There's no account. Every server I run also has submit_feedback, so agents report problems straight to a database. |
| 3 | architecture | 16.5 | 26.5 | It's one Cloudflare Worker: the site, and a stateless MCP server that older clients reach through a translation layer. It keeps state in D1. Orders run in a separate workflow pool on Durable Objects. |
| 4 | search | 27.5 | 33.5 | Ask for ApoB and Lp(a), and search_tests prices both, at both labs, in one call. |
| 5 | slots | 34.5 | 40.5 | find_slots returns open draw times. In Claude and ChatGPT, an MCP App shows them on a map. |
| 6 | consent | 41.5 | 48.5 | Then quote emails the patient a link. Only the patient can consent, and they choose if the agent sees results. |
| 7 | sharedQuote | 49.5 | 58.5 | A quote is one shared object. The agent, the widget and the patient's browser all read and change the same row. The pages poll it every five seconds, and every change is logged as an event. |
| 8 | pay | 59.5 | 66.5 | Now the agent calls order. It gets a payment-required error, pays from its own wallet, and calls again. |
| 9 | monetization | 67.5 | 76.5 | Payments go through effect-monetization, a library I wrote. It settles the payment before the handler runs, so no lab order exists until the money has landed. |
| 10 | workflow | 77.5 | 88.5 | Each order is a durable workflow. It waits on Junction's webhooks between steps. If a step fails for good, it cancels the lab order and refunds. Lab-side problems go to staff. |
| 11 | results | 89.5 | 96.5 | When results land, an MCP event tells the agent. It reads them only if the patient said yes. |
| 12 | close | 97.5 | 103.5 | It's Effect and Cloudflare throughout, tested end to end against sandboxes. The code is open source. |

The sounds land at 10.6 s (the Copy prompt click), 47.2 s (Give consent) and 64.4 s (the payment landing); keep the
words around them light.

## Notes: where each claim is in the code

Paths are from the repo root.

1. **hook.** The tools: `apps/bloodwork/src/mcp.ts:143` (`TOOLS`) and `order` at `mcp.ts:618-646`; Quest and
   Labcorp: the server description, `mcp.ts:697-698`.
2. **connect.** `SETUP_PROMPT` at `apps/bloodwork-site/src/content.ts:203` points at `LLMS_URL` (`content.ts:141`),
   served by `apps/bloodwork-site/src/routes/llms[.]txt.ts`. The server card (SEP-2127): `apps/bloodwork/src/serverCard.ts`,
   from `apps/bloodwork/server.json`; the MCP Registry's DNS proof: `apps/bloodwork/alchemy.run.ts:57-66`. No
   account: a quote's id is its only key (`apps/bloodwork/src/session.ts:5-6`, `events.ts:7-8`). `submit_feedback`:
   `packages/mcp-feedback/index.ts:27-35`, registered at `mcp.ts:588`, one row in the shared `feedback` table
   (`mcp-feedback/index.ts:55-83`, `migrations/0001_feedback.sql`).
3. **architecture.** One Worker, the site on the stage's host and the MCP server on `mcp.` it:
   `apps/bloodwork/alchemy.run.ts:1-4, 25-41` (domain and alias at 35). Stateless MCP 2026-07-28 with the Events
   extension: `mcp.ts:764-765`; `withLegacyClients` wraps it: `apps/bloodwork/src/index.ts:289`
   (`packages/mcp-legacy/index.ts:1-13, 83-140`); `events/*` beside McpServer: `index.ts:294-296`. Bindings
   (`apps/bloodwork/bindings.ts`): D1 `DB` 136 and 157, the shared `FEEDBACK` D1 158-159, R2 `MAPS` (map tiles)
   110-122 and 181, `EMAIL` Send Email from hello@bloodwork.sh 139 and 180. Crons `*/5` and hourly:
   `alchemy.run.ts:38`, `index.ts:383-411`. The OrdersPool Worker (Effect Cluster on Durable Objects) and the
   `ORDERS_POOL` service binding: `bindings.ts:231-276`, `orderWorkflowLive.ts:1-3, 20`; it gets D1 and Email too
   (`bindings.ts:272-275`), and calls Junction and Stripe from its steps (`orderSteps.ts:82-90, 106-180`). Outside:
   Junction's lab API and webhooks (`bindings.ts:160-168`), Stripe (`bindings.ts:182-187`), MPP to `WALLET` on Tempo
   and x402 on Base via Coinbase CDP (`bindings.ts:192-204`, `packages/payments/index.ts:82-117`).
4. **search.** One call, both labs, per-order fees once: `mcp.ts:147-165`. Card and wallet prices, wallet 3% less:
   `mcp.ts:156-157`, `apps/bloodwork/src/prices.ts`.
5. **slots.** `find_slots` at `mcp.ts:189`; the widget: `widget: true` (`mcp.ts:211, 296, 314, 374`),
   `_meta.ui.resourceUri` (`mcp.ts:564`), `ui://bloodwork/widget-<hash>.html` (`mcp.ts:505-516`), the map
   (`mcp.ts:526`).
6. **consent.** `quote` emails the link (`mcp.ts:222, 732-734`). Consent needs the emailed link's signed token:
   `session.ts:321`, `token.ts:57-60`. The results choice: `quotes.ts:1308-1330` (`giveConsent`).
7. **sharedQuote.** One row in D1 and its event log: `save` writes the row and appends `quote.updated` (with `by`:
   agent or patient) in one batch, then announces it to event subscribers: `apps/bloodwork/src/quotes.ts:1121-1163`.
   The row on screen shows the real columns `consented_at` and `results_opt_in` (`migrations/0001_quotes.sql:38`);
   the quote's status is derived from them (`quotes.ts:282`). The agent reads it with `get_order` (`mcp.ts:355`) or `events/poll` and event webhooks (`events.ts:756-768`). The
   widget polls `/q/<id>/state` every 5 s and says "I've given consent" / "I've paid" in the chat with `ui/message`
   (`apps/bloodwork-site/src/widget/QuoteStatus.tsx:11, 16-19, 42, 61-100`). The quote page polls the same endpoint
   every 5 s (`apps/bloodwork-site/src/quote/useQuote.ts:30-37`), served at `session.ts:425`, and posts consent and
   edits to `/q/<id>/<action>` (`session.ts:1-11, 271`). The orders page, reached by an emailed link with no account,
   flips results sharing (`apps/bloodwork/src/ordersPage.ts:1-11, 398`). It's polling, not push, apart from event
   webhooks to the agent. There's no sign-in: "signed in on the site" means holding the emailed link.
8. **pay.** The two `order` calls and the `_meta` keys: `order`'s description, `mcp.ts:633-636`. The sample order is
   labelled on screen as a sandbox sample.
9. **monetization.** effect-monetization is Matt Condon's (shrugs) MIT package (its `package.json`: author, and
    repository github.com/shrugs/effect-monetization). bloodwork's `OrderPaywall` is `paywall` without `settleAfter`
    (`mcp.ts:610-615`), so it pays first: `effect-monetization/src/mcp.ts:94-98` (only a receipt runs the handler,
    as `Paid`); `pay` is verify, then settle (`src/index.ts:215-219`); settling is uninterruptible once started
    (`src/index.ts:193-197`); an x402 settle answer that isn't a success is refused (`src/rails/X402.ts:276-280`).
    0.8.0 (commit bebfcbc here) made a settle answer with no transaction, as Coinbase CDP's refusals are, decode as
    unsettled (`src/rails/X402.ts:113-114`) rather than fail. The rails: MPP on Tempo and x402 on Base
    (`packages/payments/index.ts:84-90, 112-115`). The card by Stripe shared payment token isn't shown: it was never
    turned on (`apps/bloodwork/CLAUDE.md:55`).
10. **workflow.** One workflow per quote (`orderWorkflow.ts:14-22`) on the Durable Object pool, journalled so a
    restart resumes (`orderWorkflowLive.ts:1-10`, proved by `e2e/bloodwork-cluster.ts`). The steps, in order:
    `orderWorkflowLive.ts:154-204`: payment (compensation: refund, 160-167), createJunctionOrder (compensation: cancel
    it, 175), wait for `RequisitionCreated` (178), bookSlot, emailRequisition, wait for `Drawn` and `ResultsReady`
    (194-195), emailResults. Statuses: `orderSteps.ts:146` (ordered), `227` (booked), `webhooks.ts:68` (drawn),
    `webhooks.ts:86` (resulted); `ORDER_STATUSES` at `ordering.ts:136`. The webhooks that signal the waits:
    `webhooks.ts:56-90`, verified per Standard Webhooks and applied once per `svix-id` (`webhooks.ts:313-321`,
    `standardWebhooks.ts:53-68`). Failure: `orderSteps.ts:78-90` (refund, status failed). Cancel: `ordering.ts:591`.
    Lab-side endings raise a `junction_<status>` incident: `webhooks.ts:44-54, 99`, `orderStore.ts:221`.
11. **results.** `results.ready` and `results.critical` (`events.ts:122-137`) reach the agent by `events/poll` or a
    webhook only with the patient's opt-in (`events.ts:26, 239-241, 253-257`); `get_order` is the fallback
    (`mcp.ts:355`); `get_results` refuses with `results_not_shared` otherwise (`results.ts:71-77`). Results are read
    from the lab when asked, not kept (`mcp.ts:725-726`).
12. **close.** Effect 4.2.0 (`apps/bloodwork/package.json:15`); Workers, D1, R2, Email and Durable Objects declared in
    `apps/bloodwork/alchemy.run.ts` and `bindings.ts`. e2e: `e2e/bloodwork-junction.ts` (Junction's sandbox),
    `e2e/bloodwork-payments.ts` (Tempo testnet, Base Sepolia via CDP, Stripe test mode), `e2e/bloodwork-cluster.ts`,
    `e2e/bloodwork-hosts.ts`, and the runner `e2e/bloodwork.ts`. The repo: github.com/bot-boyz/bloodwork.sh.
