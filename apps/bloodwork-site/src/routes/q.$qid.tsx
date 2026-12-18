import { createFileRoute, notFound } from "@tanstack/react-router"
import { getGlobalStartContext } from "@tanstack/react-start"
import { QuotePage } from "../quote/QuotePage"

// A quote's page (bloodwork.sh/q/<id>), never indexed and with no analytics script (the Worker counts its views
// without the id). The Worker (apps/bloodwork's src/session.ts) looks the quote up and renders this with its state;
// the loader's data carries it to the browser, so hydration matches.
export const Route = createFileRoute("/q/$qid")({
  loader: () => {
    const page = getGlobalStartContext()?.quote

    if (!page) throw notFound()

    return page
  },
  head: () => ({
    meta: [
      { title: "Your blood test · bloodwork.sh" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" }
    ]
  }),
  component: Quote
})

function Quote() {
  return <QuotePage page={Route.useLoaderData()} />
}
