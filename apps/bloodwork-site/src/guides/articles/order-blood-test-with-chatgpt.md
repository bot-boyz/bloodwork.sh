---
description: Add bloodwork.sh to ChatGPT as a custom MCP server, on the web or in the desktop app, then ask for a Quest or Labcorp blood test. Which plans can order, and each step.
query: chatgpt blood test order
ask: order a lipid panel for me
updated: 2026-11-24
---
# How to order a blood test with ChatGPT

To order a blood test with ChatGPT, add bloodwork.sh as a custom MCP server at chatgpt.com/plugins (Add, then Add custom MCP server, URL https://mcp.bloodwork.sh, No authentication), connect it, and ask for the test in a new chat. Free and Plus accounts can search, quote and order this way, and so can workspaces whose admins add it.

## Which ChatGPT plans can order a blood test?

- Free and Plus: ChatGPT searches tests and prices, makes the quote, reschedules and reads results. It asks you to approve the quote and any reschedule; searches and reads don’t ask.
- Business, Enterprise and Edu: on Business, [only admins and owners can create and publish plugins for custom MCP servers](source:chatgpt-connectors-developer-mode-and-mcp-apps-in-chatgpt), so ask yours to add it.
- Phone: [you can’t connect custom MCP servers on mobile](source:chatgpt-connectors-developer-mode-and-mcp-apps-in-chatgpt). Add it on the web or in the desktop app, and it’s then in your chats.

## How do I add bloodwork.sh to ChatGPT?

Add it at chatgpt.com, or in the desktop app from the “@” rail under Customize → Plugins. [Workspace permissions and security restrictions, including Lockdown, apply](source:chatgpt-connectors-custom-mcp-server), and you [don’t need to turn on Developer Mode first](source:chatgpt-connectors-developer-mode-and-mcp-apps-in-chatgpt).

1. At chatgpt.com/plugins, click Add, then Add custom MCP server, and [enter a name](source:chatgpt-connectors-custom-mcp-server): bloodwork.sh. A name can be used once per account.
2. Paste https://mcp.bloodwork.sh as the server URL. It’s a streamable HTTP server, which ChatGPT [supports along with SSE](source:chatgpt-connectors-custom-mcp-server).
3. Set Authentication to No authentication. ChatGPT [offers OAuth, No authentication, and OAuth or no authentication](source:chatgpt-connectors-custom-mcp-server) and starts on OAuth, which fails here with “Couldn’t discover OAuth settings”. bloodwork.sh has no sign-in.
4. [Review the risk warning, select “I understand and want to continue”, then “Create as a plugin”](source:chatgpt-connectors-custom-mcp-server).
5. In the “Connect bloodwork.sh” dialog, click Connect.
6. In a new chat, [type @ and select the plugin](source:chatgpt-connectors-custom-mcp-server), then say “test my ApoB”.

If you ask ChatGPT to set bloodwork.sh up for you, it may draft a plugin with Plugin Creator. That draft shows as Installed but never connects, so add it with Add custom MCP server instead.

The desktop app opens in Codex mode, which adds servers with `codex mcp add bloodwork --url https://mcp.bloodwork.sh` instead of this form. Its Work mode takes only servers with sign-in.

When bloodwork.sh adds tools, [open the connection at ChatGPT Plugins](source:chatgpt-connectors-connect-chatgpt) and select Refresh so ChatGPT sees them.

## What happens after I ask ChatGPT for a test?

1. ChatGPT searches every test you named, priced for your ZIP, with the nearest Quest and Labcorp centers and their soonest open times. This needs no personal details.
2. It makes a quote with your name, date of birth, sex, email, phone and address (or ZIP). OpenAI notes that [write actions by default require confirmation](source:chatgpt-connectors-custom-mcp-server), so ChatGPT asks you first. Nothing is charged.
3. bloodwork.sh emails you a link to the quote’s page: tests, lab, time and total. You give consent there (Junction’s HIPAA authorization and telehealth consent, our terms, and whether ChatGPT may see your results). Only you can.
4. You pay by card on that page. An agent with its own wallet can pay from it instead, 3% less ([how that works](/guides/pay-for-blood-test-x402)).
5. The lab order is placed, the draw is booked, and you get the requisition, time, address and a front-desk code by email.
6. You walk in to the patient service center. There are no at-home draws.

An independent physician in Junction’s network signs every order, and the price includes the physician’s order and the draw. Both are charged once per order, so one quote with every test you want costs less than separate orders.

## How much does a blood test cost this way?

The quote is each test’s price at the chosen lab, for your state. A lipid panel at Quest is from {card:lipid-panel:quest} by card, and HbA1c from {card:hba1c:quest}. Prices were read {checked}.

{prices:lipid-panel,cmp,hba1c,apob}

The full list is on [the price page](/pricing). Some lab-testing sites charge less for a single test when you order yourself; [the MCP server comparison](/guides/lab-test-mcp-servers) has their cited prices.

## Can ChatGPT see my results?

Only if you agreed on the consent page. Then ChatGPT can read each marker’s value, unit, reference range and the lab’s flag once the lab reports, and your results come to you by email either way. You can change that choice at bloodwork.sh/orders. A doctor interprets results, not bloodwork.sh. For results you already have, see [getting results into Claude or ChatGPT](/guides/blood-test-results-in-claude).

## Who can order?

Adults 18 and over, in every US state except New York, New Jersey and Rhode Island.
