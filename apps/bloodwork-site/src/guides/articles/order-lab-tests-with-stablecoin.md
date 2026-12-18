---
description: Paying for a Quest or Labcorp blood test with a stablecoin on bloodwork.sh: what a stablecoin is, which three dollar stablecoins it takes on Base and Tempo, what the network fee is paid in, and the 3% wallet price.
query: pay with stablecoin
ask: pay for my lab order with stablecoins from your wallet
updated: 2026-11-20
---
# How to order lab tests with a stablecoin

bloodwork.sh takes three US dollar stablecoins for Quest and Labcorp blood tests: USDC on Base (over x402), and OUSD or USDC.e on Tempo (over MPP). Your AI agent pays the quote’s exact dollar total from its wallet after you approve the order from a link in your email, and a stablecoin payment costs 3% less than a card: a [comprehensive metabolic panel](/panels/cmp) at Quest is {wallet:cmp:quest} from a wallet and {card:cmp:quest} by card.

## What is a stablecoin?

The Federal Reserve’s economists define it this way: [“Stablecoins are a category of crypto-assets designed to maintain a stable value against a non-crypto reference asset.”](source:federal-reserve-stablecoin-markets) The three bloodwork.sh accepts all track the US dollar. What backs each one, in its issuer’s or network’s words:

- USDC: Circle says it is [backed 100% by highly liquid cash and cash-equivalent assets and is redeemable 1:1 for US dollars](source:circle-usdc).
- OUSD: Tempo’s docs say [reserves are maintained at major financial institutions in compliance with US regulatory requirements](source:tempo-ousd-guide).
- USDC.e: Tempo says [it is backed 1:1 by native USDC in Stargate liquidity infrastructure](source:tempo-bridge-layerzero).

## Which stablecoins does bloodwork.sh accept, and on which networks?

- USDC on Base, paid over x402.
- OUSD on Tempo, paid over MPP. It’s the first currency the MPP payment request offers.
- USDC.e on Tempo, paid over MPP. It’s the second.

Only these three coins, on these networks, can pay. USDC on Ethereum or Solana, for example, would first have to reach Base or Tempo, so the network matters as much as the coin. If your agent’s wallet doesn’t hold one of the three, you pay by card on the quote’s page.

## How does a stablecoin payment go?

You ask your agent for the tests. It finds a Quest or Labcorp patient service center near your ZIP and a draw time, then makes a quote, and bloodwork.sh emails you a link to it. On that page you see the total and approve the order; the agent can’t approve for you. If you’ve chosen to pay from the agent’s wallet, it calls the `order` tool, gets the price back as a payment request offering both rails, pays in the stablecoin it holds, and calls again with the payment. The lab order is placed, the draw is booked, and the requisition comes to your email.

A quote lasts 24 hours. If its draw time has gone by the time the agent pays, nothing is charged and the agent gets the nearest open times instead.

The step-by-step protocol detail is in the walkthroughs for [x402](/guides/pay-for-blood-test-x402) and [MPP](/guides/pay-for-blood-test-mpp).

## What about network fees?

The quote’s total is what bloodwork.sh receives. What each network says about its fees:

- On Base over x402, the x402 Foundation says [x402 is free for the customer and the merchant; they pay only nominal payment network fees](source:x402-home).
- On Tempo, [every network fee is paid in a USD stablecoin](source:tempo-pay-fees-in-stablecoins), and [you never need to buy ETH or another token to pay it](source:tempo-pay-fees-in-stablecoins).

## How much does a stablecoin payment save?

3% off the card price on every test, panel and order. A few at Quest, each the lowest price across states:

- [Lipid panel](/panels/lipid-panel): {wallet:lipid-panel:quest} by stablecoin, {card:lipid-panel:quest} by card.
- [TSH](/tests/tsh): from {wallet:tsh:quest} by stablecoin, from {card:tsh:quest} by card.
- [Ferritin](/tests/ferritin): {wallet:ferritin:quest} by stablecoin, {card:ferritin:quest} by card.

Both prices for every test are on [the price list](/pricing).

## What if I cancel?

Before the draw, the agent can cancel with `cancel_order`. A stablecoin payment is sent back by hand, by a person on our team, to the wallet it came from. A card is refunded at once.

## How do I start?

Connect bloodwork.sh to [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt), or paste the setup prompt on this page into your agent. For a single coin, see [paying with USDC](/guides/order-lab-tests-with-usdc) or [with OUSD](/guides/order-lab-tests-with-ousd).
