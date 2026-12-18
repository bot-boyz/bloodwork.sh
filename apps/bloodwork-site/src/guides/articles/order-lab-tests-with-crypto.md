---
description: Which crypto pays for a Quest or Labcorp blood test on bloodwork.sh (USDC on Base over x402, OUSD or USDC.e on Tempo over MPP), how the agent pays inside the conversation after you consent, the 3% wallet price, and refunds.
query: pay for blood test with crypto
ask: order my blood test and pay from your wallet
updated: 2026-11-20
---
# How to order lab tests with crypto

You can pay for a Quest or Labcorp blood test with crypto on bloodwork.sh, as long as the crypto is a US dollar stablecoin: USDC on Base, paid over x402, or OUSD or USDC.e on Tempo, paid over MPP. Bitcoin, ether and other coins aren’t accepted. Your AI agent pays from its own wallet inside the conversation, once you’ve approved the order from a link in your email, and a wallet pays 3% less than a card: ApoB at Quest is from {wallet:apob:quest} from a wallet and from {card:apob:quest} by card.

## Which cryptocurrencies does bloodwork.sh accept?

Three dollar stablecoins, on two networks:

- USDC on Base, over x402. Circle describes USDC as [a digital dollar backed 100% by highly liquid cash and cash-equivalent assets and redeemable 1:1 for US dollars](source:circle-usdc). [Base is built by Coinbase](source:base-docs-home).
- OUSD on Tempo, over MPP. Tempo’s docs say [Open USD (OUSD) is a USD stablecoin operated by Open Standard](source:tempo-ousd-guide).
- USDC.e on Tempo, over MPP. [USDC.e is the bridged representation of USDC on Tempo](source:tempo-bridge-layerzero).

Every test is priced in dollars, and each payment is for the exact dollar amount of the quote. A wallet that holds only bitcoin, ether or another token can’t pay; you can pay by card instead.

## What are x402 and MPP?

They’re the two ways an agent pays a web service in the middle of a request. Both start from the same idea: the server answers HTTP 402 Payment Required with a price, and the client pays and asks again.

- x402 is an open standard: [if a request arrives without payment, the server responds with HTTP 402, prompting the client to pay and retry](source:x402-home). [Coinbase contributed the protocol](source:x402-linux-foundation-announces-operational-l) to the Linux Foundation’s x402 Foundation.
- MPP, the Machine Payments Protocol, is [an open protocol co-authored by Tempo and Stripe that lets any buyer, an agent, app or person, pay any seller in the same HTTP request](source:mpp-overview).

Each payment request from bloodwork.sh offers both, and the agent pays with whichever one its wallet speaks. On MPP the request lists OUSD first and USDC.e second. Developers can follow the [x402 walkthrough](/guides/pay-for-blood-test-x402) or the [MPP walkthrough](/guides/pay-for-blood-test-mpp).

## How does the agent pay inside the conversation?

1. You ask your agent for a test. It finds it, a Quest or Labcorp patient service center near your ZIP and an open draw time.
2. The agent makes a quote, and bloodwork.sh emails you a link to it. The page shows the tests, the lab, the time and the total, and you approve the order there. Only you can do this step; the agent can’t approve for you.
3. If you’ve chosen the wallet over card and confirmed the amount, the agent calls bloodwork.sh’s `order` tool. The first call answers with the price; the agent pays it from its wallet and calls again with the payment.
4. The lab order is placed and the draw is booked. You get an email with the requisition, the time, the center’s address and a code for the front desk.

Nothing is charged before that payment. A quote is ordered once, so a repeated call returns the same order without charging again. An agent without a wallet hands you the quote’s page instead, where you pay by card.

## How much less do you pay with crypto?

A wallet pays 3% less than a card on every test. Some examples, each the lowest price across states:

- [ApoB](/tests/apob) at Quest: from {wallet:apob:quest} from a wallet, from {card:apob:quest} by card.
- [Hemoglobin A1c](/tests/hba1c) at Labcorp: {wallet:hba1c:labcorp} from a wallet, {card:hba1c:labcorp} by card.
- [Comprehensive metabolic panel](/panels/cmp) at Quest: {wallet:cmp:quest} from a wallet, {card:cmp:quest} by card.

Every test and both prices are on [the price list](/pricing). The physician’s order and the draw are charged once per order, so several tests in one order cost less than their single prices added.

## Can you get a refund on a crypto payment?

Yes, until the sample is drawn. Your agent can cancel the order with the `cancel_order` tool, which cancels both the appointment and the lab order. A card is refunded in full at once. A wallet payment is sent back by hand, by a person on our team, to the wallet it came from. If a quote is somehow paid twice, the second payment goes back the same way.

## How do I set up my agent?

Paste the setup prompt shown on this page into your agent, or follow the steps for [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt). To read the other stablecoin pages: [paying with a stablecoin](/guides/order-lab-tests-with-stablecoin), [with USDC](/guides/order-lab-tests-with-usdc) and [with OUSD](/guides/order-lab-tests-with-ousd).
