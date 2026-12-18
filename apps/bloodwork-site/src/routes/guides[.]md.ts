import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/guides.md")({ server: { handlers: { GET: () => agentFile("/guides.md") } } })
