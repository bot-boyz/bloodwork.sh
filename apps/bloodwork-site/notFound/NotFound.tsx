import { useHydrated, useLocation } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { SETUP_PROMPT } from "../src/content"
import css from "./page.css?url"

const COPY_LABELS = { idle: "Copy prompt", copied: "Copied", failed: "Select it and copy" } as const

// The 404 page: the root route's notFoundComponent, which the Worker renders for any path it has nothing for (as
// markdown instead for a `.md` path or a markdown Accept: negotiate.ts `notFound`). Its own stylesheet, never the
// site's, and the scene (scene.ts) once it has hydrated: a cracked specimen tube dripping into a pool.
export const NotFound = () => {
  const { pathname } = useLocation()
  const hydrated = useHydrated()
  const [copied, setCopied] = useState<keyof typeof COPY_LABELS>("idle")

  useEffect(() => {
    void import("./scene").then(({ mountScene }) => mountScene())
  }, [])

  useEffect(() => {
    if (copied !== "copied") return
    const reset = setTimeout(() => setCopied("idle"), 1600)

    return () => clearTimeout(reset)
  }, [copied])

  const copy = () =>
    navigator.clipboard.writeText(SETUP_PROMPT).then(
      () => setCopied("copied"),
      () => setCopied("failed")
    )

  return (
    <>
      <title>Not found · bloodwork.sh</title>
      <meta name="robots" content="noindex" />
      <link rel="stylesheet" href={css} precedence="default" />
      <header>
        <a href="/">
          <img src="/brand/wordmark.svg" alt="bloodwork.sh home" width="198" height="24" />
        </a>
      </header>
      <main>
        <div className="scene" data-scene aria-hidden="true">
          <canvas />
        </div>
        <section className="copy">
          <p className="tag">[ 404 · specimen rejected ]</p>
          <h1>We drew a blank.</h1>
          <p className="lede">
            There’s nothing at <code data-path>{pathname.length > 48 ? `${pathname.slice(0, 47)}…` : pathname}</code>.
          </p>
          <p className="hint" data-hint hidden>
            Click the dark to draw blood. Knock the tube if you must.
          </p>
          <nav aria-label="Ways out">
            <ul>
              <li>
                <a href="/">Back to bloodwork.sh</a> <span>Blood tests your agent can order, book and pay for.</span>
              </li>
              <li>
                <a href="/llms.txt">/llms.txt</a> <span>The whole site, for language models.</span>
              </li>
              <li>
                <a href="#prompt">The setup prompt</a> <span>One paste and your agent can order tests.</span>
              </li>
            </ul>
          </nav>
        </section>
        <section className="prompt" id="prompt" aria-labelledby="prompt-title">
          <h2 id="prompt-title">[ Give this to your agent ]</h2>
          <pre data-prompt>{SETUP_PROMPT}</pre>
          <div className="actions">
            <button type="button" data-copy-prompt hidden={!hydrated} onClick={() => void copy()}>
              {COPY_LABELS[copied]}
            </button>
            <span role="status" className="sr-only" data-copy-status>
              {copied === "copied" ? "Setup prompt copied" : ""}
            </span>
          </div>
        </section>
      </main>
    </>
  )
}
