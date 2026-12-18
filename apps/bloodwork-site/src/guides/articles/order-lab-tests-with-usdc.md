---
description: Paying for a Quest or Labcorp blood test with USDC on bloodwork.sh: native USDC on Base over x402, or bridged USDC.e on Tempo over MPP, which one a wallet uses, and the 3% wallet price.
query: pay with USDC
ask: pay for my blood test with USDC
updated: 2026-11-20
---
# How to order lab tests with USDC

bloodwork.sh takes USDC for Quest and Labcorp blood tests in two forms: USDC on Base, paid over x402, and USDC.e on Tempo, paid over MPP. Your AI agent pays the quote’s total from its wallet after you approve the order from a link in your email, and USDC pays the wallet price, 3% under card: [Hemoglobin A1c](/tests/hba1c) at Quest is from {wallet:hba1c:quest} in USDC and from {card:hba1c:quest} by card.

## What is USDC?

USDC is Circle’s dollar stablecoin. Circle describes it as [a digital dollar backed 100% by highly liquid cash and cash-equivalent assets and redeemable 1:1 for US dollars](source:circle-usdc), [natively issued on 38 blockchains](source:circle-usdc), and says it publishes [monthly reserve attestations by a Big Four accounting firm](source:circle-usdc).

## USDC on Base or USDC.e on Tempo?

Whichever your agent’s wallet holds. Each payment request from bloodwork.sh offers both, and the agent picks.

- USDC on Base, over x402. Base is a blockchain that [is built by Coinbase](source:base-docs-home), and USDC is native there. x402 is the payment standard Coinbase contributed to the Linux Foundation; Coinbase’s docs note that [USDC is the most common asset](source:x402-how-it-works) on it.
- USDC.e on Tempo, over MPP. Tempo’s docs say [USDC.e is the bridged representation of USDC on Tempo](source:tempo-bridge-layerzero) and that [it is backed 1:1 by native USDC in Stargate liquidity infrastructure](source:tempo-bridge-layerzero). USDC sent to Tempo [arrives as USDC.e](source:tempo-ousd-guide). On MPP, bloodwork.sh’s request lists OUSD first and USDC.e second, so a wallet holding only USDC.e still pays.

USDC on other networks, such as Ethereum or Solana, can’t pay directly. It has to be on Base, or on Tempo as USDC.e.

## How does the agent pay with USDC?

1. You ask for the tests. The agent finds a Quest or Labcorp patient service center near your ZIP and an open time, and makes a quote.
2. bloodwork.sh emails you the quote’s link. You check the total and approve the order. The agent can’t do this for you.
3. Once you’ve chosen the agent’s wallet over card, it calls the `order` tool and gets back a payment request for the quote’s wallet price.
4. It signs the USDC payment and calls again. Over x402 the payment travels as a signed payload; over MPP, as a payment credential. bloodwork.sh settles it, places the lab order and books the draw, and the requisition comes to your email.

The quote is ordered once, so a retried call never charges twice. Over plain HTTP the same order is `POST /v1/orders` with the quote’s id, answered with 402 and a `PAYMENT-REQUIRED` header until it’s paid. The [x402 walkthrough](/guides/pay-for-blood-test-x402) and the [MPP walkthrough](/guides/pay-for-blood-test-mpp) go through each step.

## How much does USDC save over a card?

3% on every test. Examples, each the lowest price across states:

- [Hemoglobin A1c](/tests/hba1c) at Quest: from {wallet:hba1c:quest} in USDC, from {card:hba1c:quest} by card.
- [Liver panel](/panels/liver-panel) at Labcorp: {wallet:liver-panel:labcorp} in USDC, {card:liver-panel:labcorp} by card.
- [Lp(a)](/tests/lpa) at Labcorp: {wallet:lpa:labcorp} in USDC, {card:lpa:labcorp} by card.

Every price is on [the price list](/pricing).

## What happens to my USDC if I cancel?

Until the sample is drawn, your agent can cancel with `cancel_order`, which cancels the appointment and the lab order. A person on our team sends the USDC back by hand to the wallet it came from.

## How do I connect my agent?

Follow the steps for [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt), or paste the setup prompt on this page into your agent. For the other coin bloodwork.sh takes, see [paying with OUSD](/guides/order-lab-tests-with-ousd); for an overview, [paying with a stablecoin](/guides/order-lab-tests-with-stablecoin).
