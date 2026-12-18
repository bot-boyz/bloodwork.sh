import { createFileRoute } from "@tanstack/react-router"
import { TOOLS_INDEX_PAGE_DATA as page } from "../guides/indexes"
import { catalogHead } from "../labTests/head"
import { ToolsIndexPage } from "../tools/ToolsIndex"

// The loader shares the page's chunk (the calculators' text is in no other page's bundle) and answers its head.
export const Route = createFileRoute("/tools/")({
  codeSplitGroupings: [["loader", "component"]],
  loader: () => catalogHead(page),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <ToolsIndexPage page={page} />
})
