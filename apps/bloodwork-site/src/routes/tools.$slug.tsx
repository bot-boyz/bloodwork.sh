import { createFileRoute, notFound } from "@tanstack/react-router"
import { catalogHead } from "../labTests/head"
import { ToolPage } from "../tools/ToolPage"
import { TOOL_PAGES_DATA } from "../tools/tools"

const pageOf = (slug: string) => TOOL_PAGES_DATA.find((page) => page.slug === slug)

// The loader shares the page's chunk and answers its head; an unknown slug is the 404.
export const Route = createFileRoute("/tools/$slug")({
  codeSplitGroupings: [["loader", "component"]],
  loader: ({ params }) => {
    const page = pageOf(params.slug)

    if (!page) throw notFound()

    return catalogHead(page)
  },
  head: ({ loaderData }) => loaderData ?? {},
  component: Tool
})

function Tool() {
  const page = pageOf(Route.useParams().slug)

  return page ? <ToolPage page={page} /> : null
}
