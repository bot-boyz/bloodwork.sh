import { createFileRoute, notFound } from "@tanstack/react-router"
import { ComparisonPage } from "../guides/GuidePages"
import { COMPARISON_PAGES_DATA } from "../guides/compare"
import { catalogHead } from "../labTests/head"

const pageOf = (slug: string) => COMPARISON_PAGES_DATA.find((page) => page.slug === slug)

// The loader shares the page's chunk and answers its head; an unknown slug is the 404.
export const Route = createFileRoute("/compare/$slug")({
  codeSplitGroupings: [["loader", "component"]],
  loader: ({ params }) => {
    const page = pageOf(params.slug)

    if (!page) throw notFound()

    return catalogHead(page)
  },
  head: ({ loaderData }) => loaderData ?? {},
  component: Comparison
})

function Comparison() {
  const page = pageOf(Route.useParams().slug)

  return page ? <ComparisonPage page={page} /> : null
}
