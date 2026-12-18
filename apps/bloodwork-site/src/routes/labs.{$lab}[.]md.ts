import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/labs/{$lab}.md")({
  server: { handlers: { GET: ({ params }) => agentFile(`/labs/${params.lab}.md`) } }
})
