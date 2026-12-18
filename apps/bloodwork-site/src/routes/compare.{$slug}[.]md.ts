import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/compare/{$slug}.md")({
  server: { handlers: { GET: ({ params }) => agentFile(`/compare/${params.slug}.md`) } }
})
