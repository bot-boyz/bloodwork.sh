---
description: A worked Machine Payments Protocol example: an agent pays for a Quest or Labcorp blood test in OUSD on Tempo, with the 402 challenge, the retry with Authorization: Payment and the receipt, over HTTP, over MCP and from the mppx command line.
query: machine payments protocol example
ask: pay for my blood test over MPP from your wallet
updated: 2026-11-25
---
# A Machine Payments Protocol example: paying for a blood test in OUSD on Tempo

The Machine Payments Protocol (MPP) lets a client pay inside an HTTP request: the server answers 402 with a challenge, the client pays and retries with a credential, and the response carries a receipt. A bloodwork.sh order is a working example. The agent sends a consented quote’s id to `POST https://bloodwork.sh/v1/orders`, gets a 402 asking for the quote’s wallet price in OUSD or USDC.e on Tempo (or its card price by Stripe shared payment token), signs the transfer and sends the request again with `Authorization: Payment`. The answer is the placed order, with the draw booked, and a `Payment-Receipt` header. A wallet pays 3% less than a card: ApoB at Quest is from {wallet:apob:quest} from a wallet and from {card:apob:quest} by card.

## What is the Machine Payments Protocol?

MPP is [an open protocol co-authored by Tempo and Stripe](source:mpp-overview) that [standardizes HTTP 402 for machine-to-machine payments](source:mpp-protocol). It [works with stablecoins, cards and bank transfers](source:mpp-overview). The protocol has four steps:

1. [Request the resource.](source:mpp-protocol)
2. [Receive a 402 Challenge.](source:mpp-protocol)
3. [Fulfill the payment and retry with a Credential.](source:mpp-protocol)
4. [Receive the resource and Receipt.](source:mpp-protocol)

Over HTTP the challenge travels in `WWW-Authenticate`, the credential in `Authorization` and the receipt in `Payment-Receipt` ([MPP’s transports](source:mpp-dev-transports)). Over MCP the credential and receipt travel in `_meta`, under `org.paymentauth/credential` in the tool call and `org.paymentauth/receipt` in the result ([the same page](source:mpp-dev-transports)). [Stripe users can accept payments over MPP through its PaymentIntents API](source:mpp-machine-payments-protocol).

## What are Tempo and OUSD?

Tempo is [a purpose-built blockchain for stablecoin financial products](source:tempo-home), and [it charges network fees in USD stablecoins, not a gas token](source:tempo-developers), so a wallet holding only stablecoins can pay.

[Open USD (OUSD) is a USD stablecoin operated by Open Standard, an independent company](source:tempo-ousd-guide), and Tempo calls it [the recommended stablecoin for holding balances, accepting payments, and settling on Tempo](source:tempo-ousd-guide). Bridge, which issues it, [discloses its reserves monthly](source:bridge-ousd-reserves).

MPP’s Tempo charge is [a one-time TIP-20 token transfer](source:mpp-dev-tempo-charge): [the client signs a TIP-20 transfer transaction and the server broadcasts it to Tempo](source:mpp-dev-tempo-charge), and [settlement completes in about 500 ms with deterministic finality](source:mpp-dev-tempo-charge). bloodwork.sh offers two currencies on Tempo: OUSD first, then USDC.e.

## Paying for a bloodwork.sh order over MPP

The order needs a quote the person consented to from their emailed link, still inside its 24 hours, with its draw time still open. The first request carries only the quote’s id:

```bash
curl -i -X POST https://bloodwork.sh/v1/orders \
  -H 'content-type: application/json' \
  -d '{"quote_id":"q_…"}'
```

bloodwork.sh answers 402 with one MPP challenge per currency, OUSD then USDC.e, then one for a card (`method="stripe"`, below):

```http
HTTP/1.1 402 Payment Required
content-type: application/json
cache-control: no-store
www-authenticate: Payment id="…", realm="mcp.bloodwork.sh", method="tempo", intent="charge", request="eyJhbW91bnQiOi…", description="bloodwork.sh blood test 3f9c…", expires="…", opaque="…"
www-authenticate: Payment id="…", realm="mcp.bloodwork.sh", method="tempo", intent="charge", request="eyJhbW91bnQiOi…", description="bloodwork.sh blood test 3f9c…", expires="…", opaque="…"
www-authenticate: Payment id="…", realm="mcp.bloodwork.sh", method="stripe", intent="charge", request="eyJhbW91bnQiOi…", description="bloodwork.sh blood test 3f9c…", expires="…", opaque="…"
payment-required: eyJ4NDAyVmVyc2lvbiI6…
```

```json
{
  "message": "Payment required",
  "refusedBy": null,
  "data": {
    "challenges": ["Payment id=\"…\", realm=\"mcp.bloodwork.sh\", method=\"tempo\", …", "…"],
    "x402Version": 2,
    "resource": { "url": "https://bloodwork.sh/v1/orders", "…": "…" },
    "accepts": [{ "scheme": "exact", "network": "eip155:8453", "…": "…" }]
  }
}
```

Each challenge’s `request` is base64url JSON naming the amount in the token’s smallest unit, the token’s address, bloodwork.sh’s receiving address and a reference to the quote as `externalId` (a keyed hash, so the payment never reveals the quote’s id). Each challenge is bound to the quote and expires with it. The body’s `data.challenges` repeats them. The `payment-required` header and `data.accepts` are the x402 rail, USDC on Base, offered in the same response; an MPP client can ignore them.

The agent picks a challenge, signs the transfer and sends the same request again with the credential, a base64url JSON of the challenge it answers, the signed payload and the payer:

```bash
curl -i -X POST https://bloodwork.sh/v1/orders \
  -H 'content-type: application/json' \
  -H 'authorization: Payment eyJjaGFsbGVuZ2UiOnsi…' \
  -d '{"quote_id":"q_…"}'
```

bloodwork.sh checks the credential against the challenge, broadcasts the transfer, and answers 200 with the order and its receipt:

```http
HTTP/1.1 200 OK
content-type: application/json
payment-receipt: eyJtZXRob2QiOiJ0ZW1wbyIs…
```

```json
{
  "quote_id": "q_…",
  "status": "paid",
  "order": {
    "status": "paid",
    "payment": {
      "rail": "mpp",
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

The body is trimmed here; it’s the whole order as the `get_order` tool shows it, and `reference` is the Tempo transaction hash. The receipt decodes to:

```json
{ "method": "tempo", "reference": "0x…", "status": "success", "timestamp": "…" }
```

Then the lab order is placed, the draw is booked, and the person gets an email with the requisition, the time, the center’s address and a code for the front desk.

## Paying from the command line with mppx

MPP’s `mppx` command-line client [makes HTTP requests with automatic MPP and x402 payment handling](source:mpp-dev-cli), so it can place the order in one command. Create an account, fund it with OUSD or USDC.e on Tempo, then send the quote’s id as JSON:

```bash
mppx account create --account main
mppx https://bloodwork.sh/v1/orders -J '{"quote_id":"q_…"}' --protocol mpp -i
```

`-J` sends the JSON body as a POST, `--protocol mpp` picks the MPP challenge over x402’s, and `-i` prints the response headers, `Payment-Receipt` among them.

## Can an agent pay by card over MPP?

Yes, with a Stripe shared payment token. The same 402 from `POST https://bloodwork.sh/v1/orders`, or -32042 from the MCP `order` tool, carries a third MPP challenge with `method="stripe"` and `intent="charge"`. Its request asks for the quote’s card price in cents, in `usd`: ApoB at Quest is {card:apob:quest} this way. Its `methodDetails` hold `networkId`, bloodwork.sh’s Stripe profile (`profile_…`), and `paymentMethodTypes`, `["card"]`.

A shared payment token (SPT) is [a scoped grant to use the customer’s payment method](source:stripe-spt), and [the agent grants SPTs to your Stripe profile, each with usage and expiration limits](source:stripe-spt). The agent grants one to the profile in `networkId` for at least the challenge’s amount. One capped below the amount is refused, and nothing is charged.

The credential’s payload is [the token’s id](source:mpp-dev-stripe-charge), which starts with `spt_`:

```json
{ "spt": "spt_…" }
```

bloodwork.sh [creates a PaymentIntent with the SPT and confirms it](source:mpp-dev-stripe-charge). The receipt’s `method` is `stripe` and its `reference` is the PaymentIntent’s id (`pi_…`); the order’s payment has rail `card`. A spent SPT is refused if it’s sent again. It’s a card payment like the quote page’s Stripe checkout, so an order cancelled before the draw is refunded at once.

## Does the same payment work over MCP?

Yes. The MCP server at https://mcp.bloodwork.sh has an `order` tool that takes the quote’s id. Called without a payment, it fails with JSON-RPC error -32042 whose `data.challenges` holds the same MPP challenges, beside x402’s terms under `data.x402`:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "error": {
    "code": -32042,
    "message": "Payment required",
    "data": {
      "httpStatus": 402,
      "challenges": [
        { "id": "…", "realm": "mcp.bloodwork.sh", "method": "tempo", "intent": "charge", "request": { "…": "…" } }
      ],
      "x402": { "x402Version": 2, "accepts": [{ "…": "…" }] }
    }
  }
}
```

The code and `error.data.challenges` are as [MPP’s MCP transport](source:mpp-dev-transports) specifies, so mppx’s MCP client pays it as it is. The agent calls again with its credential in the call’s `_meta`:

```json
{
  "jsonrpc": "2.0",
  "id": 8,
  "method": "tools/call",
  "params": {
    "name": "order",
    "arguments": { "quote_id": "q_…" },
    "_meta": {
      "org.paymentauth/credential": { "challenge": { "…": "…" }, "payload": { "…": "…" }, "source": "did:pkh:eip155:4217:0x…" }
    }
  }
}
```

The result is the order, as `get_order` shows it, with the receipt in the result’s `_meta["org.paymentauth/receipt"]`.

## What happens when something is wrong?

- The quote has no consent, has expired, or its draw time has gone: nothing is charged. Over HTTP the answer is a 409 with an `error` saying which; over MCP it’s an error result whose `error.details` and `next` hold the fix.
- The credential isn’t accepted: the answer is the challenge again, with an `error` saying the payment wasn’t accepted.
- The quote was already ordered: calling again answers the same order with no new challenge, so nothing is charged twice.

## How much less does a wallet pay?

3% less than card, on every test, over MPP and x402 alike. Some examples, both prices the lowest across states, read {checked}:

- ApoB at Quest: {wallet:apob:quest} from a wallet, {card:apob:quest} by card ([ApoB](/tests/apob)).
- Lp(a) at Labcorp: {wallet:lpa:labcorp} from a wallet, {card:lpa:labcorp} by card.
- Lipid panel at Quest: {wallet:lipid-panel:quest} from a wallet, {card:lipid-panel:quest} by card.

Every test is on [the price list](/pricing). The same order paid in USDC on Base is in [the x402 example](/guides/pay-for-blood-test-x402).

## When should an agent pay from its wallet?

When the person asked for the order, agreed to its total on the consent page, and chose the wallet over card. Otherwise the agent pays by card with a Stripe shared payment token, if its platform gives it one, or hands them the quote’s page to pay by card through Stripe. Before the draw, a paid order can be cancelled: a card is refunded at once, and a wallet payment is sent back by hand to the wallet it came from.

To connect an agent, see [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt).
