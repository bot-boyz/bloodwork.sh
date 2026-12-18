// Every e2e but bloodwork-prod.ts (the deployed site, read only) tests a local stack attached to sandboxes. Imported first by the harness (and
// by the e2es that don't use it), this refuses to start against Junction's production (bloodwork's `sync:tests` alone
// reads it, with JUNCTION_PRODUCTION=true) or with a target URL that isn't this machine.

if (process.env.JUNCTION_PRODUCTION === "true")
  throw new Error("e2es run on Junction's sandbox only; JUNCTION_PRODUCTION is set")

const local = (hostname: string) =>
  hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1" || hostname === "[::1]"

// The one target an e2e takes from the environment: the mock ChatGPT host (e2e/bloodwork-widget.ts).
const mock = process.env.MOCK_URL

if (mock && !local(new URL(mock).hostname)) throw new Error(`e2es test the local stack only; MOCK_URL is ${mock}`)
