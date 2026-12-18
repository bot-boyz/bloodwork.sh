# mcp-legacy

`withLegacyClients(endpoint)`, which the MCP endpoint is wrapped in: older Streamable HTTP clients (codex-cli, SDK 1.x) on our stateless 2026-07-28 servers, still stateless (no `Mcp-Session-Id`; GET stays 405).

- A POST without the 2026-07-28 header or request metadata is an older client's: `initialize` is answered from the server's own `server/discover` (the offered version if it's one of `LEGACY_VERSIONS`, without `logging` or `listChanged`), notifications get 202, `ping` `{}`, and every other request goes on with the 2026-07-28 headers and metadata merged into its own `_meta` (so payment credentials still arrive), client capabilities empty.
- So old clients get no elicitation, no notifications or subscriptions, no batches, and pay only if they can set a call's `_meta` (else the handoff page).
- e2e: `e2e/legacyMcp.ts` (the official SDK client, pinned 1.32.1, and raw 2025-06-18/2025-03-26 handshakes), run from the server's e2e.
