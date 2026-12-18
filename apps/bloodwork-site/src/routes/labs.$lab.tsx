import { createFileRoute, notFound } from "@tanstack/react-router"
import { LabPage } from "../labTests/LabPages"
import { LAB_PAGES_DATA } from "../labTests/catalog"
import { catalogHead } from "../labTests/head"

const pageOf = (lab: string) => LAB_PAGES_DATA.find((page) => page.lab === lab)

// The loader shares the page's chunk (the catalog is in no other page's bundle) and answers its head; an unknown lab
// is the 404.
export const Route = createFileRoute("/labs/$lab")({
  codeSplitGroupings: [["loader", "component"]],
  loader: ({ params }) => {
    const page = pageOf(params.lab)

    if (!page) throw notFound()

    return catalogHead(page)
  },
  head: ({ loaderData }) => loaderData ?? {},
  component: Lab
})

function Lab() {
  const page = pageOf(Route.useParams().lab)

  return page ? <LabPage page={page} /> : null
}
