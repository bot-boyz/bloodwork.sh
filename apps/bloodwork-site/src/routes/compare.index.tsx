import { createFileRoute } from "@tanstack/react-router"
import { GuideIndexPage } from "../guides/GuidePages"
import { GUIDE_INDEX_PAGES_DATA } from "../guides/indexes"
import { catalogHead } from "../labTests/head"

const page = GUIDE_INDEX_PAGES_DATA.find((index) => index.kind === "compare")!

// The loader shares the page's chunk (the comparisons are in no other page's bundle) and answers its head.
export const Route = createFileRoute("/compare/")({
  codeSplitGroupings: [["loader", "component"]],
  loader: () => catalogHead(page),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <GuideIndexPage page={page} />
})
