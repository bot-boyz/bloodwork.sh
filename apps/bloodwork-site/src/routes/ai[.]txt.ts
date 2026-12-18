import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/ai.txt")({ server: { handlers: { GET: () => agentFile("/ai.txt") } } })
