---
description: Paying for a Quest or Labcorp blood test with OUSD (Open USD) on Tempo: what OUSD is, how an agent pays it over MPP after you approve the order, how to get OUSD, and the 3% wallet price.
query: pay with OUSD
ask: pay for my blood test with OUSD
updated: 2026-11-20
---
# How to order lab tests with OUSD

bloodwork.sh takes OUSD on Tempo for Quest and Labcorp blood tests, paid over MPP (the Machine Payments Protocol). OUSD is the first currency every MPP payment request from bloodwork.sh offers. Your AI agent pays from its Tempo wallet once you’ve approved the order from a link in your email, and pays 3% less than a card: a [thyroid panel](/panels/thyroid-panel) at Quest is {wallet:thyroid-panel:quest} in OUSD and {card:thyroid-panel:quest} by card.

## What is OUSD?

OUSD is Open USD. Tempo’s docs describe it as [a USD stablecoin operated by Open Standard, an independent company whose founding partners include Coinbase, Mastercard, Shopify, Stripe, and Visa](source:tempo-ousd-guide). On Tempo the token’s name is [OpenUSD and its symbol OUSD](source:tempo-ousd-guide).

- Issuance: [OUSD is issued natively on Tempo](source:tempo-ousd-guide), so [it does not depend on a bridge](source:tempo-ousd-guide).
- Reserves: [reserves are maintained at major financial institutions in compliance with US regulatory requirements](source:open-standard-home).
- Minting and redemption: [businesses can mint and redeem Open USD at no cost and with no artificial limits on volume](source:open-standard-introducing-open-usd), through [integration partners, which set access, supported regions, and any charges](source:tempo-ousd-guide).
- Governance: [Open USD will be operated by Open Standard, an independent company with a board made up of Open USD’s partners](source:open-standard-introducing-open-usd).

## How does an agent pay for a blood test in OUSD?

Over MPP, which is [an open protocol co-authored by Tempo and Stripe that lets any buyer, an agent, app or person, pay any seller in the same HTTP request](source:mpp-overview).

1. Your agent finds the tests, a Quest or Labcorp patient service center near your ZIP and a draw time, and makes a quote.
2. bloodwork.sh emails you a link to the quote. You see the total there and approve the order. Only you can.
3. Once you’ve chosen to pay from the agent’s wallet, it calls the `order` tool. The answer is a payment request for the quote’s wallet price, and its MPP part names OUSD first, then USDC.e.
4. The agent pays in OUSD on Tempo and calls again with the payment credential. bloodwork.sh checks the payment against the quote, places the lab order and books the draw. The requisition, the time and the center’s address come to your email.

The same order is plain HTTP for command-line wallets: `POST /v1/orders` on bloodwork.sh with the quote’s id answers 402 until it’s paid. The [MPP walkthrough](/guides/pay-for-blood-test-mpp) has each request and header.

## How do you get OUSD onto Tempo?

Tempo’s docs list three ways:

- [Mint or redeem through an integration partner](source:tempo-ousd-guide), who [mint and redeem OUSD 1:1 with USD](source:tempo-ousd-guide).
- [Swap on the Stablecoin DEX](source:tempo-ousd-guide), Tempo’s exchange between stablecoins.
- Bridge, then swap: [if you bridge USDC to Tempo, it arrives as USDC.e. Swap it to OUSD on the Stablecoin DEX](source:tempo-ousd-guide).

A wallet that holds USDC.e on Tempo doesn’t need to swap for bloodwork.sh: the payment request accepts USDC.e as its second currency. On Tempo, [every network fee is paid in a USD stablecoin](source:tempo-pay-fees-in-stablecoins), so a wallet holding only OUSD can cover it.

## How much does paying in OUSD save?

OUSD pays the wallet price, 3% less than card on every test. A few, each the lowest price across states:

- [Vitamin D](/tests/vitamin-d) at Quest: {wallet:vitamin-d:quest} in OUSD, {card:vitamin-d:quest} by card.
- [Hemoglobin A1c](/tests/hba1c) at Labcorp: {wallet:hba1c:labcorp} in OUSD, {card:hba1c:labcorp} by card.
- [Thyroid panel](/panels/thyroid-panel) at Quest: {wallet:thyroid-panel:quest} in OUSD, {card:thyroid-panel:quest} by card.

All of them are on [the price list](/pricing).

## Can an OUSD payment be refunded?

Until the sample is drawn, your agent can cancel the order with `cancel_order`. A person on our team then sends the OUSD back by hand to the wallet it came from.

## What else can pay?

x402 with USDC on Base, or a card on the quote’s page; see [paying with USDC](/guides/order-lab-tests-with-usdc), [paying with crypto](/guides/order-lab-tests-with-crypto) and the [x402 walkthrough](/guides/pay-for-blood-test-x402). To connect an agent, follow the steps for [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt), or paste the setup prompt on this page.
