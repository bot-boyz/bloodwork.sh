import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/panels/{$slug}.md")({
  server: { handlers: { GET: ({ params }) => agentFile(`/panels/${params.slug}.md`) } }
})
