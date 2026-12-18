import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/llms-full.txt")({
  server: { handlers: { GET: () => agentFile("/llms-full.txt") } }
})
