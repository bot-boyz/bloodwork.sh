---
description: Six public MCP servers for blood tests, compared on what an agent can actually do with each: search, quote, book, order, pay, and whether it needs an account. Read-only servers included, with each fact cited.
query: blood test mcp
ask: which MCP server can order my blood test
updated: 2026-11-19
---
# Blood test MCP servers compared

Of the six public blood test MCP servers we checked, bloodwork.sh is the only one where the agent places the order and can pay for it inside the conversation. Goodlabs lets a signed-in member’s agent book lab visits and fill a cart, but [checkout always happens on goodlabs.com](source:goodlabs-connect-ai). Picardo, TestWell and Vitals Vault return a link where the person finishes the order. JustLabs is [public, unauthenticated and read-only](source:justlabs-llms). For a single test, Picardo costs less than bloodwork.sh today, and Goodlabs and TestWell cost more once their fees are counted.

## Which blood test MCP servers can place an order?

- bloodwork.sh: yes. The agent quotes, the person consents from an emailed link, then the agent pays from its wallet or hands the person a card checkout page. The lab order and the draw are booked by bloodwork.sh.
- Goodlabs: books and cancels lab visits and builds a cart; [checkout for any tests your agent adds to the cart always happens on goodlabs.com](source:goodlabs-connect-ai).
- Picardo: returns catalogue data and an order link. [Nothing is ordered until the consents are accepted and the order is paid](source:picardo-llms), on Picardo’s site.
- TestWell: [all read-only](source:testwell-developers); it quotes and hands off a prefilled cart, and [purchases complete on test-well.com](source:testwell-developers).
- Vitals Vault: hands [a person to Build Your Own Panel through a public, read-only MCP server](source:vitals-mcp).
- JustLabs: no ordering tool; [account, checkout, results and API paths are refused](source:justlabs-developers).

## What can each server do?

### bloodwork.sh

Endpoint https://mcp.bloodwork.sh, streamable HTTP, no sign-in. Tools search tests and prices for a ZIP, find draw times at Quest and Labcorp centers, make a quote (which emails the person a consent link), order and pay, reschedule, cancel, and read results if the person agreed to share them. Payment is over MPP or x402 from the agent’s wallet, 3% less than card, or by card on the quote’s page. Adults 18 and over, every state but New York, New Jersey and Rhode Island.

### Goodlabs

Endpoint [https://goodlabs.com/mcp/user](source:goodlabs-connect-ai), for [Claude, ChatGPT, Codex, Grok or any MCP client](source:goodlabs-connect-ai). Connecting [opens a Goodlabs sign-in window](source:goodlabs-connect-ai), and [every connection is scoped to the signed-in member’s own data](source:goodlabs-connect-ai). The agent can read [exact values, units and history for any marker you track](source:goodlabs-connect-ai), [find nearby lab appointment slots and schedule from chat](source:goodlabs-connect-ai), and [queue up new tests](source:goodlabs-connect-ai). Labs: [Quest and Labcorp nationwide except NY/NJ, BioReference in NY/NJ only](source:goodlabs-llms).

### Picardo

Endpoints [mcp.picardo.health/claude for Claude and mcp.picardo.health/chatgpt for ChatGPT](source:picardo-llms), with [no sign-in, API key or account for an order link](source:picardo-llms); [placing the order creates the person’s Picardo account](source:picardo-llms). Payment is [a card payment through Stripe](source:picardo-llms). Picardo [sells Labcorp blood tests to adults in the US](source:picardo-llms), [except New York, New Jersey, Rhode Island, Pennsylvania, Maryland, Massachusetts, Hawaii and Maine](source:picardo-llms), and [a licensed physician reviews every order before any test is run](source:picardo-llms).

### TestWell

Endpoint [https://www.test-well.com/mcp, a streamable HTTP server with no auth](source:testwell-developers), and needs [no API key](source:testwell-developers). Ordering on the site means you [create an account and check out](source:testwell-llms). Labs: [Quest, Labcorp and BioReference](source:testwell-home), with [New York and New Jersey orders drawn at BioReference](source:testwell-developers); [Rhode Island is the only state excluded](source:testwell-home).

### Vitals Vault

Vitals Vault’s server is there to [hand a person to Build Your Own Panel through a public, read-only MCP server](source:vitals-mcp). It accepts and returns [no PHI, account, order or payment data](source:vitals-mcp).

### JustLabs

Endpoint [mcp.justlabs.health/mcp, StreamableHTTP, public, no authentication, read-only](source:justlabs-llms). JustLabs [lets people order Quest Diagnostics blood tests without insurance](source:justlabs-llms).

## Which ones need an account?

Goodlabs needs a Goodlabs sign-in to connect. TestWell and Picardo need none to connect, and the account comes at checkout on their sites. bloodwork.sh, JustLabs and Vitals Vault have no accounts. bloodwork.sh identifies the person by the email the consent link goes to.

## Which is cheapest for one test?

Picardo, today. ApoB alone through bloodwork.sh is from {card:apob:quest} at Quest and {card:apob:labcorp} at Labcorp, by card. The same test is listed at:

- Picardo: [ApoB at Labcorp for $8.40 on its own](source:picardo-167015), and [a blood draw at a Labcorp location is free](source:picardo-llms).
- Goodlabs: [ApoB from $24, a $12 test](source:goodlabs-apolipoprotein-b) plus [a $12 lab fee per visit](source:goodlabs-billing-payments-hsa-fsa-receipts).
- TestWell: [$34.49 at Quest or $45.99 at Labcorp, $28.49 or $39.99 plus a $6 lab processing fee](source:testwell-apolipoprotein-b).

With their fees counted, Goodlabs and TestWell cost more than bloodwork.sh for ApoB alone. bloodwork.sh’s prices (read {checked}) include the physician’s order and the draw, charged once per order, so several tests in one order cost less than their single prices added. The per-site comparisons go further: [Goodlabs](/compare/goodlabs), [Picardo](/compare/picardo), [TestWell](/compare/testwell). Every bloodwork.sh price is on [the price list](/pricing).

## Which should an agent use?

- To order and pay without leaving the conversation, with no account: bloodwork.sh.
- To work with a Goodlabs member’s own biomarker history and appointments: Goodlabs.
- To price tests and send the person a link to buy them: Picardo, TestWell or Vitals Vault.
- To look up Quest tests and prices without ordering: JustLabs.

To connect bloodwork.sh, see [Claude](/guides/order-blood-test-with-claude) or [ChatGPT](/guides/order-blood-test-with-chatgpt). How the wallet payment works is in [paying over x402](/guides/pay-for-blood-test-x402).
