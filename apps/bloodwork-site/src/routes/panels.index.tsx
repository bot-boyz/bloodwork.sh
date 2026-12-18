import { createFileRoute } from "@tanstack/react-router"
import { IndexPage } from "../labTests/TestPage"
import { INDEX_PAGES_DATA } from "../labTests/catalog"
import { catalogHead } from "../labTests/head"
import { markersOf } from "../labTests/markers"

const page = INDEX_PAGES_DATA.find((index) => index.kind === "panel")!

// The loader shares the page's chunk (the catalog is in no other page's bundle) and answers its head.
export const Route = createFileRoute("/panels/")({
  codeSplitGroupings: [["loader", "component"]],
  loader: () => catalogHead(page),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <IndexPage page={page} markers={markersOf("panel")} />
})
