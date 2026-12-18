# anti-slop (vendored)

- Source: https://github.com/k-mistele/anti-slop at `b7c1619b4d51b4815e89ba3700a975a6ec54b8c3` (2026-11-15), copied from `skills/install-anti-slop/assets/anti-slop`. Previous base `5360c123dfe89a20edab7b277099dd423247a8dd`; the local copy matched it byte for byte and upstream only added files, so the update applied every change to the core plugins.
- Entry points: `index.ts` (generic rules), `effect/index.ts` (Effect rules), registered in the root `oxlint.config.ts`.
- Not vendored (opt-in upstream): `jev/`, `martinfowler/` and `diff-rules/` (model-backed checks and Martin Fowler smell rules).
- Deviations: none in the rules. Runs in `bun run check` (and so the pre-commit hook) after `bun fmt --check`, as `bun --bun oxlint` (oxlint's TS config loader needs Node ≥ 22.18; Bun provides it). Rules left out are listed with their reasons in `oxlint.config.ts`. The `@effect/tsgo` oxlint presets aren't used: the Effect diagnostics already run in `bun run typecheck`.
