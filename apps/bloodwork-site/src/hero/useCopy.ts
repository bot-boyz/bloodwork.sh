import { useEffect, useRef, useState } from "react"

// Copies text to the clipboard and reports "copied" for a moment after, for the copy buttons' feedback.
export const useCopy = (): { copied: boolean; copy: (text: string) => void } => {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), 1800)
      },
      () => setCopied(false)
    )
  }

  return { copied, copy }
}
