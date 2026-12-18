import { createFileRoute } from "@tanstack/react-router"
import { PricingPage } from "../labTests/LabPages"
import { PRICING_PAGE_DATA } from "../labTests/catalog"
import { catalogHead } from "../labTests/head"

// The loader shares the page's chunk (the catalog is in no other page's bundle) and answers its head.
export const Route = createFileRoute("/pricing")({
  codeSplitGroupings: [["loader", "component"]],
  loader: () => catalogHead(PRICING_PAGE_DATA),
  head: ({ loaderData }) => loaderData ?? {},
  component: () => <PricingPage page={PRICING_PAGE_DATA} />
})
