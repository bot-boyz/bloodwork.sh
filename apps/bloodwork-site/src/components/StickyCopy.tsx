import { useEffect, useState } from "react"
import { track } from "../analytics"
import { SETUP_PROMPT } from "../content"
import { useCopy } from "../hero/useCopy"

// Phones and tablets (below xl): the setup prompt's copy button at the bottom of the screen within thumb reach, shown
// only while none of the page's setup prompts' own copy buttons is on screen (so never on the first screen), after room
// at the page's end so it never covers the footer's end.
export const StickyCopy = () => {
  const { copied, copy } = useCopy()
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const buttons = document.querySelectorAll("[data-copy-prompt]")
    const visible = new Set<Element>()

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target)
        else visible.delete(entry.target)
      }

      setShown(visible.size === 0)
    })

    for (const button of buttons) observer.observe(button)

    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div aria-hidden="true" className="h-24 xl:hidden" />
      <div
        data-sticky-copy-bar={shown ? "shown" : "hidden"}
        hidden={!shown}
        className="fixed inset-x-0 bottom-0 z-20 border-vein border-t bg-void px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] xl:hidden"
      >
        <button
          type="button"
          data-sticky-copy
          onClick={() => {
            copy(SETUP_PROMPT)
            track("prompt_copied", { where: "sticky" })
          }}
          className="h-12 w-full cursor-pointer rounded-sm border-0 bg-arterial font-medium font-mono text-base text-void"
        >
          {copied ? "Copied" : "Copy setup prompt"}
        </button>
      </div>
    </>
  )
}
