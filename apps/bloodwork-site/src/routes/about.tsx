import { createFileRoute } from "@tanstack/react-router"
import { ArticlePage } from "../guides/GuidePages"
import { ABOUT_PAGE_DATA as page } from "../guides/about"
import { catalogHead } from "../labTests/head"

// The loader shares the page's chunk (the about text is in no other page's bundle) and answers its head.
export const Route = createFileRoute("/about")({
  codeSplitGroupings: [["loader", "component"]],
  loader: () => catalogHead(page),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <ArticlePage page={page} />
})
