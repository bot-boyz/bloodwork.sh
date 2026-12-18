import { createFileRoute, notFound } from "@tanstack/react-router"
import { TestPage } from "../labTests/TestPage"
import { TEST_PAGES_DATA } from "../labTests/catalog"
import { catalogHead } from "../labTests/head"

const pageOf = (slug: string) => TEST_PAGES_DATA.find((test) => test.path === `/panels/${slug}`)

// The loader shares the page's chunk, so the catalog is in no other page's bundle. It answers the page's head (an
// unknown slug is the 404); the page itself is looked up from the params, not carried a second time as loader data.
export const Route = createFileRoute("/panels/$slug")({
  codeSplitGroupings: [["loader", "component"]],
  loader: ({ params }) => {
    const page = pageOf(params.slug)

    if (!page) throw notFound()

    return catalogHead(page)
  },
  head: ({ loaderData }) => loaderData ?? {},
  component: Test
})

function Test() {
  const page = pageOf(Route.useParams().slug)

  return page ? <TestPage page={page} /> : null
}
