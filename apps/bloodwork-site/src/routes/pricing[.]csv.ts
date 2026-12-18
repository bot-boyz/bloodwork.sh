import { createFileRoute } from "@tanstack/react-router"
import { agentFile } from "../../ai/files"

export const Route = createFileRoute("/pricing.csv")({ server: { handlers: { GET: () => agentFile("/pricing.csv") } } })
