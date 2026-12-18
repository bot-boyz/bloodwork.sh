---
description: A worked x402 example: an agent pays for a Quest or Labcorp blood test in USDC on Base, with the 402 response, the retry with PAYMENT-SIGNATURE and the order that comes back, over HTTP and over MCP.
query: x402 example
ask: pay for my blood test from your wallet
updated: 2026-11-20
---
# An x402 example: paying for a blood test from an agent wallet

x402 is an open standard for paying over plain HTTP: [if a request arrives without payment, the server responds with HTTP 402, prompting the client to pay and retry](source:x402-home). A bloodwork.sh order is a working example. The agent sends a consented quote’s id to `POST https://bloodwork.sh/v1/orders`, gets a 402 with the price, signs a USDC payment on Base and sends the same request again with it. The answer is the placed order, with the draw booked. A wallet pays 3% less than a card: ApoB at Quest is from {wallet:apob:quest} from a wallet and from {card:apob:quest} by card.

## What is x402?

The repository describes it as [an open standard for internet native payments that aims to support all networks and forms of value](source:x402-x402). [Coinbase contributed the protocol](source:x402-linux-foundation-announces-operational-l) to the Linux Foundation’s x402 Foundation. Three properties matter for agents:

- [x402 is free for the customer and the merchant; they pay only nominal payment network fees](source:x402-home).
- [USDC is the most common asset, but sellers can accept any ERC-20 token on EVM networks or SPL token on Solana](source:x402-how-it-works).
- [There is no checkout page, card form or signup flow](source:x402-welcome).

## How does the x402 flow work?

Coinbase sums it up as a handshake: [the server quotes a price in its response, the client pays, and the same interaction completes with the resource](source:x402-how-it-works). On the wire it takes four steps:

1. The client sends its request. The server answers 402 with `PAYMENT-REQUIRED`, [a header holding a base64 PaymentRequired object](source:x402-x402) that lists what it accepts.
2. The client picks one, signs the payment and sends the request again with `PAYMENT-SIGNATURE`, [a header containing the PaymentPayload](source:x402-x402).
3. The server checks it with a [facilitator, a server that verifies and executes payments for one or many networks](source:x402-x402).
4. On success the server answers with the resource and `PAYMENT-RESPONSE`, [a header with the settlement response as base64 JSON](source:x402-x402).

## Paying for a bloodwork.sh order over x402

The order needs a quote the person consented to from their emailed link, still inside its 24 hours, with its draw time still open. The first request carries only the quote’s id:

```bash
curl -i -X POST https://bloodwork.sh/v1/orders \
  -H 'content-type: application/json' \
  -d '{"quote_id":"q_…"}'
```

bloodwork.sh answers 402. `PAYMENT-REQUIRED` holds x402’s requirements for this quote, base64-encoded, and the body repeats them as JSON beside MPP's challenges:

```http
HTTP/1.1 402 Payment Required
content-type: application/json
cache-control: no-store
www-authenticate: Payment id="…", realm="mcp.bloodwork.sh", method="tempo", intent="charge", request="…"
payment-required: eyJ4NDAyVmVyc2lvbiI6…
```

```json
{
  "message": "Payment required",
  "refusedBy": null,
  "data": {
    "challenges": ["Payment id=\"…\", realm=\"mcp.bloodwork.sh\", method=\"tempo\", …"],
    "x402Version": 2,
    "resource": {
      "url": "https://bloodwork.sh/v1/orders",
      "description": "bloodwork.sh blood test 3f9c…",
      "mimeType": "application/json"
    },
    "accepts": [
      {
        "scheme": "exact",
        "network": "eip155:8453",
        "asset": "<USDC on Base>",
        "amount": "<the wallet price in USDC's smallest unit>",
        "payTo": "<bloodwork.sh's receiving address>",
        "maxTimeoutSeconds": 300,
        "extra": { "name": "USD Coin", "version": "2" }
      }
    ]
  }
}
```

The `www-authenticate` line is the other rail, MPP, in the same response (more on it below). The agent signs a payment for the one entry in `accepts` and sends the same request again with the signed payload in `PAYMENT-SIGNATURE`:

```bash
curl -i -X POST https://bloodwork.sh/v1/orders \
  -H 'content-type: application/json' \
  -H 'payment-signature: eyJ4NDAyVmVyc2lvbiI6…' \
  -d '{"quote_id":"q_…"}'
```

bloodwork.sh matches the payment to the quote’s price and recipient, has the facilitator verify and settle it, and answers 200 with the order as JSON:

```http
HTTP/1.1 200 OK
content-type: application/json
payment-response: eyJzdWNjZXNzIjp0cnVl…
```

```json
{
  "quote_id": "q_…",
  "status": "paid",
  "order": {
    "status": "paid",
    "payment": {
      "rail": "x402",
      "reference": "0x…",
      "amount": "<the quote's wallet price>",
      "payer": "0x…",
      "refunded": false
    },
    "appointment": null,
    "requisition_url": null
  }
}
```

The response is trimmed here; it’s the whole order as the `get_order` tool shows it. Then the lab order is placed, the draw is booked, and the person gets an email with the requisition, the time, the center’s address and a code for the front desk.

## What happens when something is wrong?

- The quote has no consent, has expired, or its draw time has gone: the answer is a 409 with an `error` saying which, and nothing is charged.
- The payment doesn’t match the quote’s price or recipient, or the facilitator refuses it: the answer is the 402 again, and its `error` says why.
- The quote was already ordered: sending it again answers the same order with a 200 and no new challenge, so nothing is charged twice.

## Does the same payment work over MCP?

Yes. The MCP server at https://mcp.bloodwork.sh has an `order` tool that takes the quote’s id. Called without a payment, it fails with JSON-RPC error -32042, and the error’s `data` holds x402’s PaymentRequired (`x402Version`, `resource`, `accepts`) under `x402`, beside MPP’s `challenges`; `@x402/mcp`’s client pays it. The agent calls again with its signed payload in the call’s `_meta`:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "tools/call",
  "params": {
    "name": "order",
    "arguments": { "quote_id": "q_…" },
    "_meta": { "x402/payment": { "x402Version": 2, "accepted": { "…": "…" }, "payload": { "…": "…" } } }
  }
}
```

The result is the order, as `get_order` shows it, with the settlement in the result’s `_meta["x402/payment-response"]`.

## Can an agent pay with MPP instead?

Yes. Every 402 from bloodwork.sh also offers the Machine Payments Protocol, which pays in OUSD or USDC.e on Tempo: the `WWW-Authenticate: Payment` header over HTTP and `challenges` in the MCP error. The agent pays with whichever its wallet speaks, and both rails charge the same wallet price. [Paying for a blood test over MPP](/guides/pay-for-blood-test-mpp) walks through that flow the same way.

## How much less does a wallet pay?

3% less than card, on every test. Some examples, both prices the lowest across states, read {checked}:

- ApoB at Quest: {wallet:apob:quest} from a wallet, {card:apob:quest} by card ([ApoB](/tests/apob)).
- Lp(a) at Labcorp: {wallet:lpa:labcorp} from a wallet, {card:lpa:labcorp} by card.
- Lipid panel at Quest: {wallet:lipid-panel:quest} from a wallet, {card:lipid-panel:quest} by card.

Every test is on [the price list](/pricing).

## When should an agent pay from its wallet?

When the person asked for the order, agreed to its total on the consent page, and chose the wallet over card. Otherwise the agent hands them the quote’s page, where they pay by card through Stripe. Before the draw, a paid order can be cancelled: a card is refunded at once, and a wallet payment is sent back by hand to the wallet it came from.

To connect an agent, see [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt), and [how bloodwork.sh compares with other blood test MCP servers](/guides/lab-test-mcp-servers).
