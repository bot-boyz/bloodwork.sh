# bloodwork.sh

Agent-ordered cash-pay blood tests on Junction's lab API, in sandbox mode on purpose (a working demo; README.md). Bun
workspaces (`apps/*`, `packages/*`). Each workspace has its own `CLAUDE.md` with what's specific to it; read it before
working there.

- `apps/bloodwork` → bloodwork.sh and mcp.bloodwork.sh: the Worker (MCP server, quotes, orders, payments, webhooks,
  emails) and the alchemy stack.
- `apps/bloodwork-site`: the site, a TanStack Start app built into the same Worker.
- `apps/bloodwork-video`: the portfolio video (how it's built, for engineers), in Remotion (`bun run video`).
- `apps/agent-sandbox`: Cloudflare Sandboxes for `e2e/bloodwork-agents.ts`, deployed by hand
  (`bun run deploy:agent-sandbox`).
- `packages/payments`: `rails(...)`, the MPP and x402 rails (effect-monetization).
- `packages/mcp-legacy`: `withLegacyClients(endpoint)`, older MCP clients on the stateless 2026-07-28 server.
- `packages/mcp-feedback`: `submit_feedback`, rows in the stack's own `Feedback` D1.
- `packages/cold-start`: `coldStart()`, which the Effect Worker wraps its fetch in.
- `packages/chatgpt-plugin-mock`: the mock ChatGPT host the widget e2e uses (:8704); see its README.

This project declares references (upstream source to read, such as Effect and alchemy) in `agent-reference.json`;
`agent-reference status` lists them, and `agent-reference get <name>` checks one out and prints its path.

## Stacks

- `apps/bloodwork/alchemy.run.ts` is the stack (`bloodwork`); `tunnel.run.ts` is the dev tunnel's
  (`bloodwork-tunnel`), `apps/agent-sandbox/alchemy.run.ts` the agent sandboxes'. Cloudflare from
  `@alchemy.run/cloudflare`, state in Cloudflare (`Cloudflare.state()`).
- `stacks.ts` has the compatibility date.
- Every stack runs from the repo root (`-c apps/<app>/alchemy.run.ts`), so paths in them are root-relative.
- The Worker's bindings are declared in `apps/bloodwork/bindings.ts`, which the stack passes as its `env`;
  `src/env.ts` extends `Cloudflare.Env` with their `Cloudflare.InferEnv` type, so a binding removed there stops
  compiling where it's used. Never declare `Env` members by hand; `env.ts` narrows only what InferEnv can't type.
- Resources and deploys stay declared in the stacks, never created or changed out of band. To inspect the account
  (logs, R2, DOs, DNS, analytics) use the `cf` CLI or the `mcp.cloudflare.com` MCP (the `cloudflare@cloudflare`
  plugin).

## Commands

- `bun run dev`: `alchemy dev` (:8710; state in `.alchemy/`). `.env` holds dev's keys (`.env.example`).
- `bun run e2e` (and `e2e:*`): apps/bloodwork's CLAUDE.md, "e2e". Every e2e tests a local stack attached to sandboxes,
  never remote infrastructure: `e2e/local.ts`, imported first by the harness, refuses Junction's production and a mock
  host URL that isn't localhost. It writes `.e2e/<timestamp>/` with every artifact. An e2e starts a stack, a dev server
  or a tunnel with `spawnOwned` (`e2e/owned.ts`), so it can't outlive the e2e however that ends (the agent CLIs the
  host e2es drive stay on `spawn`, in the terminal's process group, so Ctrl+C reaches them); `bun e2e/teardown.ts`
  (under a minute, no stack up) checks every ending.
- `bun run check` / `bun run format`: `bun fmt` (Bun's formatter, settings and ignores in `bunfig.toml`'s `[fmt]`: 120
  columns, no semicolons, no trailing commas, imports sorted), then oxlint (`oxlint.config.ts`: the general rules in
  `GENERAL`, the vendored anti-slop rules in `tools/oxlint/anti-slop/`, and React Doctor's on the React code; it lists
  the rules left out and why, and `doctor.config.ts` shares React Doctor's list). oxlint is type-aware
  (`oxlint-tsgolint`), for `no-floating-promises` and `no-misused-promises`: mark a fire-and-forget promise with
  `void`. Then the escape ledger (`scripts/debt.ts`: every `as any`, `as unknown as`, `as never`, explicit `any`,
  `@ts-*` directive and `oxlint-disable` is counted per file, with its reason, in `debt.md`; more or fewer fails, so
  update `debt.md` with the change). A disable is `// oxlint-disable-next-line <rule> -- <reason>`. Every kept type
  assertion carries a `// SAFETY:` reason. `format` also runs `bun --bun oxlint --fix`. Non-null assertions are allowed
  because `noUncheckedIndexedAccess` makes `bytes[i]!` the normal pattern. The react-doctor skill runs the local
  binary, never `npx`.
- `bun run typecheck`: `bun check` in every workspace, then in `e2e/`. `bun run typecheck:effect`: tsgo with the
  Effect language-service diagnostics in apps/bloodwork, which `bun check` doesn't run.
- The root `overrides` pins one `@types/node` (bun-types'): a second version beside it clobbers Node's event types.
- The fence: `.githooks/pre-commit` runs `check`, `typecheck` and `typecheck:effect`, and a Claude Code hook
  (`.claude/hooks/fence.ts`) refuses `--no-verify`, `commit -n` and re-pointing the hooks. Fix what fails instead.
- `bun run plan`, then `bun run deploy --yes --no-input` (the `alchemy-deploy` skill): the `prod` stage with only
  `.env.prod` loaded through Bun (alchemy's own `--env-file` doesn't fill `process.env`, which the bindings read).
  The alchemy CLI needs Bun (`bun --bun alchemy …`), except `alchemy dev` (apps/bloodwork's CLAUDE.md says why).

## Effect conventions

Effect v4 (4.2.0). Follow https://www.effect.solutions (`Context.Service` + static `layer`, `Effect.fn`, branded Schema
types, `Schema.TaggedError`, config via a service). effect 4.0.0 final renames vs. the site's beta snippets:
`effect/http` and `effect/http-api` (not `effect/unstable/*`), `Schema.TaggedError` (HTTP status via
`{ httpApiStatus }`), `Schema.Defect()`, `Config.Redacted`/`Config.URL`; prefer `Schema.Finite` over `Schema.Number`.
The Workers glue comes from effect-cf (`Worker.makeFetchHandler`, bindings as services). `agent-reference get effect`
checks out Effect's source at the installed version (`packages/effect/test/httpapi/` for HttpApi).

The MCP server is stateless MCP 2026-07-28 (isolates share no memory), wrapped in `mcp-legacy`, with
`submit_feedback` from `mcp-feedback`.
