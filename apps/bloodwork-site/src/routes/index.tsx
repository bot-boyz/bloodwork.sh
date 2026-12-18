import { createFileRoute } from "@tanstack/react-router"
import { useEffect } from "react"
import { App } from "../App"
import { usePirsch } from "../analytics"
import { printConsole } from "../console"
import { homeHead } from "../home"
import { useScrolled } from "../scrolled"

export const Route = createFileRoute("/")({ head: homeHead, component: Home })

function Home() {
  usePirsch()
  useScrolled()
  useEffect(printConsole, [])

  return <App />
}
