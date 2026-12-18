import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/index.md")({ server: { handlers: { GET: () => agentFile("/index.md") } } })
