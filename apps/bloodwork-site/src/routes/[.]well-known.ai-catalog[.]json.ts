import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"
import { AI_CATALOG } from "../../pages"

export const Route = createFileRoute("/.well-known/ai-catalog.json")({
  server: { handlers: { GET: () => agentFile(AI_CATALOG) } }
})
