import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/panels.md")({ server: { handlers: { GET: () => agentFile("/panels.md") } } })
