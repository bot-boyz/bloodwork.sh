---
description: Three ways to get blood test results into Claude or ChatGPT: upload the report, connect a health records connector, or have results arrive as data with your consent. The limits of each, from Anthropic’s and OpenAI’s own pages.
query: upload blood test results to claude
ask: read my latest blood test results
updated: 2026-11-19
---
# How to get your blood test results into Claude

There are three ways to get blood test results into Claude: upload the lab’s PDF or a photo of it to a chat, connect a health records connector, or order through bloodwork.sh and let Claude read the results as data if you agree. Uploading is the quickest. Claude [takes PDFs and JPEG, PNG, GIF and WebP images](source:results-upload-what-kinds-of-documents-can-i-upload-to), [up to 500 MB per file and 20 files per chat](source:results-upload-what-kinds-of-documents-can-i-upload-to). ChatGPT works the same way, and also has a Health tab. Whatever an assistant says about your numbers, a doctor is the one to interpret them for you.

## How do I upload blood test results to Claude?

1. [Click the “+” button in the lower left corner of the chat box](source:results-upload-what-kinds-of-documents-can-i-upload-to) and add the PDF or photo. Dragging the file into the chat works too.
2. Ask your question about the report.

Claude [analyzes both text and visual elements, like charts, in PDFs of 100 pages or fewer](source:results-upload-what-kinds-of-documents-can-i-upload-to).

## Can I upload blood work to ChatGPT?

Yes. [Document and image uploads are available on Free and paid ChatGPT plans, on the web and in supported mobile apps](source:results-upload-file-uploads-faq). The limits OpenAI gives:

- [512 MB per document](source:results-upload-file-uploads-faq) and [20 MB per image](source:results-upload-file-uploads-faq).
- [Up to 80 files every 3 hours; Free users are limited to 3 file uploads per day](source:results-upload-file-uploads-faq).
- ChatGPT [can analyze both text and images in PDFs, including charts and diagrams](source:results-upload-file-uploads-faq).

## What is ChatGPT Health?

OpenAI’s help article on Health in ChatGPT says:

- It’s [available to eligible, logged-in ChatGPT Free, Go, Plus and Pro users in the U.S., on web, iOS, Android and the desktop app](source:results-upload-health-in-chatgpt).
- You [can choose to connect Apple Health, Health Connect, supported medical records from U.S. hospital systems, One Medical or Function Health](source:results-upload-health-in-chatgpt).
- You can [select a lab result to get help understanding what it means and how your results have changed over time](source:results-upload-health-in-chatgpt).
- [Data you sync through Health is not used to train OpenAI’s foundation models or target ads](source:results-upload-health-in-chatgpt).

OpenAI also says Health [is designed to support, not replace, medical care and is not intended for diagnosis or treatment](source:results-upload-health-in-chatgpt).

## Which health connectors does Claude have?

Anthropic announced that [in the US, Claude Pro and Max subscribers can give Claude access to their lab results and health records](source:results-upload-healthcare-life-sciences). Two connectors do it:

- HealthEx: [available to Claude Pro, Max and Ultra users in the United States at no additional charge](source:results-upload-using-the-healthex-connector-in-claude). [Chats that use it are never used to train Anthropic’s models](source:results-upload-using-the-healthex-connector-in-claude), and its [initial set-up can’t be completed from the Claude mobile app](source:results-upload-using-the-healthex-connector-in-claude).
- Function Health: [available to Claude Pro, Max and Ultra users in the United States](source:results-upload-using-the-function-connector-in-claude).

On the Free plan, uploading the report is the way in.

## How does bloodwork.sh send results to Claude?

If you order a test through bloodwork.sh, the consent page asks whether your agent may see your results. Say yes, and once the lab reports, Claude (or ChatGPT, or any MCP client) can read them directly, with nothing to upload:

- each marker’s value, the lab’s text, unit, reference range and flag (normal, abnormal or critical), and its LOINC code
- whether the report is partial or final
- a link to the lab’s PDF report, good for a day

bloodwork.sh reads the results from the lab each time they’re asked for and stores none. You get your results by email whether or not you share them, and you can turn sharing on or off at any time at bloodwork.sh/orders. The physician who signed the order phones you about a critical value. To set this up, see [ordering with Claude](/guides/order-blood-test-with-claude) or [with ChatGPT](/guides/order-blood-test-with-chatgpt).

## Who should interpret my blood test results?

A doctor. The flags and reference ranges on a report are the lab’s own. bloodwork.sh passes them on as the lab gives them and doesn’t interpret results or diagnose. If something on a report worries you, take it to your doctor. For what a test measures, each test’s page links its sources, such as [ApoB](/tests/apob).

## Which way should I use?

- You have a PDF or paper report: upload it to the chat.
- Your results are in a US hospital’s records, or with Function Health: a health connector, on the plans above.
- You’re ordering a new test: order through your agent and share the results as data. [Every test and price](/pricing) is listed.
