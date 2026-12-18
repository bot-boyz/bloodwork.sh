import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/tools/{$slug}.md")({
  server: { handlers: { GET: ({ params }) => agentFile(`/tools/${params.slug}.md`) } }
})
