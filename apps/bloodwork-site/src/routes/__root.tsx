import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { NotFound } from "../../notFound/NotFound"

// The document every page shares, with the head they all have (the 404 included); each route's head() fills in the
// rest, its meta replacing the root's of the same name. A path no route matches is the 404 scene. Every page is noindex
// but the homepage, whose head (src/home.ts) replaces the root's robots meta: bloodwork.sh runs in sandbox mode.
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0a0606" },
      { name: "robots", content: "noindex" }
    ],
    links: [
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" }
    ]
  }),
  shellComponent: Document,
  notFoundComponent: NotFound
})

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
