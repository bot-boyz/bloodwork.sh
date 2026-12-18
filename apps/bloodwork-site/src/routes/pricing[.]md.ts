import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/pricing.md")({ server: { handlers: { GET: () => agentFile("/pricing.md") } } })
