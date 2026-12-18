import { createFileRoute, notFound } from "@tanstack/react-router"
import { HubPage } from "../labTests/LabPages"
import { TestPage } from "../labTests/TestPage"
import { HUB_PAGES_DATA, TEST_PAGES_DATA } from "../labTests/catalog"
import { catalogHead } from "../labTests/head"

// /tests/<slug> is a test's page or a hub's (no test's slug is a hub's).
const pageOf = (slug: string) =>
  TEST_PAGES_DATA.find((test) => test.path === `/tests/${slug}`) ?? HUB_PAGES_DATA.find((hub) => hub.hub === slug)

// The loader shares the page's chunk, so the catalog is in no other page's bundle. It answers the page's head (an
// unknown slug is the 404); the page itself is looked up from the params, not carried a second time as loader data.
export const Route = createFileRoute("/tests/$slug")({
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

  if (!page) return null

  return "hub" in page ? <HubPage page={page} /> : <TestPage page={page} />
}
