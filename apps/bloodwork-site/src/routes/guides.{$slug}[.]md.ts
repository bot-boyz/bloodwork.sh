import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/guides/{$slug}.md")({
  server: { handlers: { GET: ({ params }) => agentFile(`/guides/${params.slug}.md`) } }
})
