---
description: Who runs bloodwork.sh, which physicians sign its orders, which labs draw and run the tests, what it costs, what it keeps about you, and whether you can order today.
query: what is bloodwork.sh
ask: order my blood tests
updated: 2026-12-18
---
# What is bloodwork.sh? A sandbox demo of agent-ordered blood tests

bloodwork.sh is a working demo of an AI agent ordering your blood tests, and it runs in sandbox mode on purpose. Every order goes through the whole flow (quote, consent, payment, booking and results) on Junction’s test lab, so no draw is booked and no money moves. Pay with the card 4242 4242 4242 4242 or testnet funds from a wallet. The code is open source at [github.com/bot-boyz/bloodwork.sh](https://github.com/bot-boyz/bloodwork.sh). The rest of this page describes how ordering works end to end, as the sandbox runs it.

## Who runs bloodwork.sh?

bloodwork.sh is run by one of the many, LLC, a Delaware limited liability company at 3500 South DuPont Highway, Dover, DE 19901, United States. The same company makes other small products for AI agents as bot boyz ([bot-boyz.biz](https://bot-boyz.biz)).

bloodwork.sh is not a lab, a doctor or a healthcare provider, and it doesn’t practice medicine.

## Who orders and signs a bloodwork.sh test?

An independent physician in Junction’s physician network signs every bloodwork.sh order. That network is Openloop Healthcare Partners, PC and its affiliated medical practices. The physician reviews the order, decides whether to approve it, and can decline it. You don’t need your own doctor’s order, and you never book a consultation.

Junction (formerly Vital) is bloodwork.sh’s lab partner. It places the order with the lab and books your appointment. If the lab flags a result as critical, the physician network is told and a physician may phone you at the number on your order. That call isn’t guaranteed, and bloodwork.sh doesn’t monitor results. The [guide to ordering a blood test without a doctor](/guides/order-blood-test-without-doctor) explains how this works across services.

## Which labs draw and run the tests?

Quest Diagnostics and Labcorp. Your agent searches both labs’ catalogs and picks a patient service center near your ZIP code, then you walk in for the draw with your requisition and a photo ID. The same lab runs the tests. See [Quest tests](/labs/quest) and [Labcorp tests](/labs/labcorp), or [every test](/tests).

## Where can you order from bloodwork.sh?

bloodwork.sh serves every US state except New York, New Jersey and Rhode Island, where its lab partner can’t place these orders. Your address on the order must be in a state it serves, and coverage follows the lab partner’s.

## Who can use bloodwork.sh?

Adults 18 and over. bloodwork.sh refuses any order for a person under 18. A test can only be ordered for the person whose blood will be drawn, and that person consents to it themselves.

## How is bloodwork.sh priced and paid?

Each price covers the lab’s tests, the blood draw, the physician’s review and bloodwork.sh’s service fee. The physician’s order and the draw are charged once per order, so several tests in one order cost less than their single prices added up. ApoB at Quest, for example, is from {card:apob:quest} by card. Every test’s price at both labs is on [/pricing](/pricing).

You pay one of two ways. By card, on Stripe Checkout, and bloodwork.sh never sees your card number. Or your agent pays from its wallet in a US-dollar stablecoin, over MPP or x402, at 3% less than the card price (ApoB at Quest is from {wallet:apob:quest}). bloodwork.sh doesn’t bill insurance. You can cancel any time before your blood is drawn and get your money back. After the draw, the sale is final.

## What happens to my data and results on bloodwork.sh?

bloodwork.sh doesn’t keep your results. It fetches them from its lab partner each time you, or an agent you allowed, asks for them. To place an order it collects what the lab needs: your name, date of birth, sex, email, phone, address and the tests you chose. Looking up tests and prices takes no personal information, and there are no accounts.

Your contact details are deleted 90 days after your results arrive. The order and payment record is kept, without your name or contact details, for accounting. bloodwork.sh doesn’t sell your data or advertise, sets no cookies, and shares your details only with the companies that carry out your order. Your agent sees your results only if you allow it on the consent page, and you can change that at [bloodwork.sh/orders](/orders).

## Is bloodwork.sh medical advice?

No. A result shows a measurement and the lab’s reference range. It doesn’t tell you whether you are healthy or ill. Nothing on bloodwork.sh, in its emails or in what its tools tell your agent is medical advice, a diagnosis or a treatment plan. Talk to a doctor about your results, and in an emergency call 911.

## What does the sandbox fake?

The test pages show what each test costs at Quest and Labcorp in production. The test lab’s own prices, draw centers and times are placeholders.

## How does an agent order from bloodwork.sh?

Paste the setup prompt below into your agent. The agent reads [llms.txt](/llms.txt), connects the MCP server at `https://mcp.bloodwork.sh` (streamable HTTP, no sign-in), or tells you where to add it in your client. Then ask for what you want, such as “test my ApoB”.

The agent finds the tests, a patient service center and a draw time near your ZIP code, and quotes the total. bloodwork.sh emails you a link to check the order and consent, which also asks whether your agent may see your results. The agent then pays from its wallet or sends you the card checkout page, and the draw is booked. Your results come to you by email, and to your agent if you said yes.

{setup}
