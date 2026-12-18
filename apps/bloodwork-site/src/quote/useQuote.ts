import { useCallback, useEffect, useRef, useState } from "react"
import type { QuoteState } from "./types"

/** The quote's state now, or undefined when the Worker couldn't answer it. */
const readState = async (id: string, query: string) => {
  const response = await fetch(`/q/${id}/state${query}`, { cache: "no-store" })

  if (!response.ok) return undefined

  // SAFETY: `/q/<id>/state` answers a QuoteState whenever it answers 200 (apps/bloodwork's src/session.ts).
  return (await response.json()) as QuoteState
}

/** Posts an edit: the new state, or the refusal's message (422) or a generic one. */
const postEdit = async (id: string, path: string, form: FormData): Promise<QuoteState | { error: string }> => {
  const response = await fetch(`/q/${id}/${path}`, { method: "POST", body: form })

  if (response.status === 422) {
    // SAFETY: a refused edit answers `{ error }` with the refusal's message (422), src/session.ts.
    return (await response.json()) as { error: string }
  }

  if (!response.ok) return { error: "That didn't go through. Try again in a moment." }

  // SAFETY: an edit answers the new QuoteState when it answers 200, src/session.ts.
  return (await response.json()) as QuoteState
}

/** How often an open page asks for the quote's state while it's visible. */
const POLL_MS = 5000

/**
 * The quote's state, kept current from `/q/<id>/state`: every 5 s while the page is visible and at once when it's
 * shown again, so a tab follows consent given and payment made in another. A poll that fails (offline for a moment)
 * leaves it to the next. `act` posts an edit and takes the state it answers, or its refusal's message.
 */
export const useQuote = (initial: QuoteState, token: string | null) => {
  const [state, setState] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const version = useRef(initial.version)

  const take = useCallback((next: QuoteState) => {
    if (next.version === version.current) return
    version.current = next.version
    setState(next)
  }, [])

  // oxlint-disable-next-line react-doctor/no-fetch-in-effect -- polls on a timer while visible; an unmount stops it and drops nothing
  useEffect(() => {
    const query = token ? `?t=${encodeURIComponent(token)}` : ""
    let timer: ReturnType<typeof setTimeout> | undefined

    const poll = async () => {
      clearTimeout(timer)

      if (document.visibilityState === "visible") {
        try {
          const next = await readState(initial.id, query)

          if (next) take(next)
        } catch {}
      }

      timer = setTimeout(() => void poll(), POLL_MS)
    }

    const shown = () => {
      if (document.visibilityState === "visible") void poll()
    }

    timer = setTimeout(() => void poll(), POLL_MS)
    document.addEventListener("visibilitychange", shown)
    window.addEventListener("focus", shown)

    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", shown)
      window.removeEventListener("focus", shown)
    }
  }, [initial.id, token, take])

  const act = useCallback(
    async (path: string, fields: Record<string, string> = {}) => {
      const form = new FormData()

      if (token) form.set("t", token)

      for (const [name, value] of Object.entries(fields)) form.set(name, value)
      setPending(path)
      setError(null)

      try {
        const body = await postEdit(initial.id, path, form)

        if ("error" in body) setError(body.error)
        else take(body)

        return !("error" in body)
      } catch {
        setError("That didn't go through. Check your connection and try again.")

        return false
      } finally {
        setPending(null)
      }
    },
    [initial.id, token, take]
  )

  return { state, error, pending, act }
}
