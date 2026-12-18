import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/tests/{$slug}.md")({
  server: { handlers: { GET: ({ params }) => agentFile(`/tests/${params.slug}.md`) } }
})
