// `/results/<quoteId>/share?t=…`: the page the results email links to when the patient kept their results from their
// agent. It asks once: allowing sets `results_opt_in` (the same flag as the consent checkbox and the orders page's
// switch) and then shows the line to paste into the agent; keeping them private links the PDF again. The link is
// signed for the order alone (src/token.ts, 90 days).
import { Effect } from "effect"
import { LAB_NAMES } from "./catalog.ts"
import { resultsPrompt, tests } from "./email.ts"
import { findQuote, setResultsSharing } from "./quotes.ts"
import { resultsLink } from "./results.ts"
import { esc, shell } from "./session.ts"
import { verifyShare } from "./token.ts"

const STYLE = `<style>
code.copy { display: block; user-select: all; font: 14px/1.4 ui-monospace, Menlo, Consolas, monospace; background: var(--bg); border: 1px solid var(--rule); border-radius: 6px; padding: 8px 10px; overflow-wrap: anywhere; }
</style>`

/** `GET` asks, `POST` allows and redirects back to the page, which then shows the line to paste. */
export const resultsShare = Effect.fn("resultsShare")(function* (
  request: Request,
  quoteId: string,
  token: string | null
) {
  const quote = yield* findQuote(quoteId)

  if (!quote?.consented_at || !(yield* verifyShare(quoteId, token))) {
    return shell(
      "Link expired",
      '<h1>This link has expired</h1>\n<p>You can still let your agent read your results from your orders page: <a href="/orders">bloodwork.sh/orders</a>.</p>',
      403
    )
  }

  if (request.method === "POST") {
    yield* setResultsSharing(quote, true)

    return new Response(null, {
      status: 303,
      headers: { location: `/results/${quoteId}/share?t=${encodeURIComponent(token ?? "")}` }
    })
  }

  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 })

  if (quote.results_opt_in) {
    return shell(
      "Your agent can read your results",
      `${STYLE}<h1>Your agent can read your results</h1>
<p>Paste this to your agent and it pulls up your results for ${esc(tests(quote))}, each value with its range and the lab's notes:</p>
<code class="copy">${esc(resultsPrompt(quote.id))}</code>
<p class="muted">Changed your mind? Turn sharing off on your orders page: <a href="/orders">bloodwork.sh/orders</a>.</p>`
    )
  }

  const pdf = yield* resultsLink(quote.id, 1)

  return shell(
    "Let your agent read your results?",
    `<h1>Let your agent read your results?</h1>
<p>Your results for ${esc(tests(quote))} from ${esc(LAB_NAMES[quote.lab])} are private: only you can open them. Allow it, and your agent can read them for this order, each value with its range and the lab's notes, and go through them with you.</p>
<form method="post"><button class="primary" type="submit">Allow my agent to read my results</button></form>
<p>Or keep them private: <a href="${esc(pdf.url)}">download the PDF</a>.</p>
<p class="muted">You can turn sharing off at any time on your orders page.</p>`
  )
})
