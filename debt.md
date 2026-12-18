# Debt

Every type or lint escape in the tracked source, counted per file: `as any`, an explicit `any`, `as unknown as`,
`as never`, `@ts-expect-error`/`@ts-ignore`/`@ts-nocheck` and `oxlint-disable`. `bun run check` runs `scripts/debt.ts`,
which fails on a file with more escapes than its row (type it properly, or add the row with its reason) or fewer (lower
the row). Vendored code (mdxcn's components in `apps/bloodwork-site/src/mdxcn/`),
generated output (TanStack Router's `apps/bloodwork-site/src/routeTree.gen.ts`) and `.d.ts` files aren't counted, nor is an
explicit `any` in `e2e/`, where oxlint allows it for reading untyped JSON.

| file | escapes | why |
| --- | --- | --- |
| `apps/bloodwork-site/src/quote/QuotePage.tsx` | 2 | React Doctor's no-fetch-in-effect: the quote's open times are one read per lab, kept out of the first render (they come from Junction), and an unmount ignores the answer. no-prevent-default on the consent form: a form action would reset it, clearing the address typed when consent is refused; the edit answers JSON, and the page needs JS for Stripe |
| `apps/bloodwork-site/src/quote/useQuote.ts` | 1 | React Doctor's no-fetch-in-effect: the quote page polls its state on a timer while visible, so a tab follows consent and payment made in another; an unmount stops the timer |
| `apps/bloodwork-site/src/sections/Video.tsx` | 1 | React Doctor's media-has-caption: the homepage's portfolio video ships without a captions track, by choice |
| `apps/bloodwork-site/src/widget/QuoteStatus.tsx` | 1 | React Doctor's no-fetch-in-effect: the MCP App's quote card polls the quote's state on a timer while it waits on the patient, to tell the chat when consent and payment land; an unmount stops the timer |
| `apps/bloodwork/bindings.ts` | 1 | `Cluster.Workflow`'s inline form keeps the workflow's resource declaration under `PlatformDeclaration`, which its type doesn't expose; yielding it is how the stack reads the pool's gateway token |
| `apps/bloodwork/src/mcp.ts` | 2 | anti-slop-effect's prefer-yield-service: `McpServer.addTool`'s `handle` may require only `McpRequestContext`, so the tools' handlers get the Worker's services from the layer that registers them, captured once (`Effect.context`) and provided to each call |
| `packages/chatgpt-plugin-mock/src/App.tsx` | 2 | React Doctor's iframe-missing-sandbox: the widget frame is on 127.0.0.1, another origin than the mock's page, as ChatGPT's sandbox is; no-misused-promises on the tool panel's async `onAction`, whose result dialkit ignores and which catches its own failures |
| `packages/chatgpt-plugin-mock/src/mcp.ts` | 1 | React Doctor's response-status check: a JSON-RPC error is JSON at any HTTP status, and `message.error` is checked |
