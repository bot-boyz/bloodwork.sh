import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/about.md")({ server: { handlers: { GET: () => agentFile("/about.md") } } })
