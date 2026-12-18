---
description: Add bloodwork.sh to Claude as a custom connector, or to Claude Code with one command, then ask Claude for a Quest or Labcorp blood test. Each step, and the parts only you can do.
query: claude blood test
ask: order an ApoB test for me
updated: 2026-11-24
---
# How to order a blood test with Claude

To order a blood test with Claude, add bloodwork.sh as a custom connector (server URL https://mcp.bloodwork.sh, no sign-in), start a new chat and name the test you want. Claude finds the test, a Quest or Labcorp patient service center near your ZIP and an open time, and quotes the total. You approve the order from a link in your email, pay by card (or an agent pays from its wallet), and walk in for the draw. Custom connectors [work on Free, Pro, Max, Ultra, Team and Enterprise plans, with Free limited to one](source:claude-connectors-getting-started-with-custom-connectors-u).

## How do I add bloodwork.sh to Claude?

Add it once, on claude.ai or in Claude Desktop:

1. Open Plugins (claude.ai/plugins, or Plugins in Desktop’s sidebar), click Add, then Add custom connector.
2. Name it bloodwork.sh, paste https://mcp.bloodwork.sh as the MCP server URL and click Continue. Claude asks for the URL [exactly as the provider documents it, including any path](source:claude-connectors-getting-started-with-custom-connectors-u); ours is the root, with no path.
3. The second step is Authentication, where Claude shows [the authentication settings it detected](source:claude-connectors-getting-started-with-custom-connectors-u). For bloodwork.sh that’s No sign-in, already selected, with a warning that the server is open to anyone. bloodwork.sh has no accounts. Click Add, and Claude shows the connector as Connected.

Claude reaches remote servers from Anthropic’s cloud, so the connector works [across claude.ai, Claude Desktop, Cowork and the mobile apps](source:claude-connectors-getting-started-with-custom-connectors-u) once it’s added. In a chat, you turn connectors on [from the “+” button on the lower left, then “Connectors”](source:claude-connectors-getting-started-with-custom-connectors-u).

On a Team plan, [only Owners and Primary Owners can add custom connectors](source:claude-connectors-getting-started-with-custom-connectors-u). Members then find it under Customize → Connectors and [click “Connect”](source:claude-connectors-getting-started-with-custom-connectors-u).

## How do I add it to Claude Code?

One command adds it for every project:

> claude mcp add --transport http --scope user bloodwork https://mcp.bloodwork.sh

Start a new session and say “test my ApoB”. Any other agent can connect itself from the setup prompt on this page.

## What happens after I ask Claude for a test?

1. Claude searches for every test you named, priced for your ZIP, with the nearest center and its soonest open time. A price check needs no personal details and sends nothing to anyone.
2. Claude makes a quote with your name, date of birth, sex, email, phone and address (or ZIP). It picks the cheaper lab with an open time nearby, unless you ask for one, and holds the quote for 24 hours. Nothing is charged.
3. bloodwork.sh emails you a link to the quote’s page, with the tests, lab, time and total. There you give consent: Junction’s HIPAA authorization and telehealth consent, our terms, and whether Claude may see your results. Only you can give it.
4. You pay. Claude gives you the quote’s page and you pay by card, or an agent with a wallet pays from it over MPP or x402, 3% less than card. More in [paying from an agent wallet](/guides/pay-for-blood-test-x402).
5. The lab order is placed and the draw booked. You get an email with the requisition, the time, the center’s address and a code for the front desk.
6. You walk in to the Quest or Labcorp center at that time. bloodwork.sh doesn’t book at-home or mobile draws.

An independent physician in Junction’s network signs every order. The price includes the physician’s order and the draw, and both are charged once per order, so several tests in one quote cost less than ordering them one by one.

Claude’s help center says to [review Claude’s tool approval requests and click “Allow always” only for a server and tool you trust to run unsupervised](source:claude-connectors-getting-started-with-custom-connectors-u). Whatever you allow, no order goes through without the consent you give from your email.

## What does a blood test cost through Claude?

Each test has a price at each lab, and the quote adds them up for your state. ApoB at Quest is from {card:apob:quest} by card, or {wallet:apob:quest} from an agent’s wallet, with results in about {turnaround:apob:quest}. Prices were read {checked}.

{prices:apob,lpa,hba1c,lipid-panel}

Every test and panel is on [the price list](/pricing). Sites where you order on the web yourself often charge less for a single test; [the comparisons](/compare/goodlabs) show by how much.

## Can Claude read my results?

Only if you said yes on the consent page. Then, once the lab reports, Claude can read each marker’s value, unit, the lab’s reference range and flag, and a link to the lab’s PDF. You get your results by email either way, and you can turn sharing on or off later at bloodwork.sh/orders. A doctor interprets results; bloodwork.sh doesn’t diagnose. More in [getting results into Claude](/guides/blood-test-results-in-claude).

## Who can order a blood test this way?

Adults 18 and over in every US state except New York, New Jersey and Rhode Island. The same server works in ChatGPT: see [ordering with ChatGPT](/guides/order-blood-test-with-chatgpt).
