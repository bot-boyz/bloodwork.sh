import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/robots.txt")({ server: { handlers: { GET: () => agentFile("/robots.txt") } } })
