import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/compare.md")({ server: { handlers: { GET: () => agentFile("/compare.md") } } })
