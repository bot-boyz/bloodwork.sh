import { createFileRoute, notFound } from "@tanstack/react-router"
import { ArticlePage } from "../guides/GuidePages"
import { ARTICLE_PAGES_DATA } from "../guides/articles"
import { catalogHead } from "../labTests/head"

const pageOf = (slug: string) => ARTICLE_PAGES_DATA.find((page) => page.slug === slug)

// The loader shares the page's chunk and answers its head; an unknown slug is the 404.
export const Route = createFileRoute("/guides/$slug")({
  codeSplitGroupings: [["loader", "component"]],
  loader: ({ params }) => {
    const page = pageOf(params.slug)

    if (!page) throw notFound()

    return catalogHead(page)
  },
  head: ({ loaderData }) => loaderData ?? {},
  component: Article
})

function Article() {
  const page = pageOf(Route.useParams().slug)

  return page ? <ArticlePage page={page} example /> : null
}
