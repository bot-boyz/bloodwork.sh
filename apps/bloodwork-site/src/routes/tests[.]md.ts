import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/tests.md")({ server: { handlers: { GET: () => agentFile("/tests.md") } } })
