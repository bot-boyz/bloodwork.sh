import { useEffect, useRef, useState } from "react"

/** Stripe.js, as apps/bloodwork's src/stripe.ts names it. */
const STRIPE_JS = "https://js.stripe.com/dahlia/stripe.js"

type EmbeddedCheckout = { mount: (selector: HTMLElement) => void; destroy: () => void }

type StripeFactory = (key: string) => {
  createEmbeddedCheckoutPage: (options: { fetchClientSecret: () => Promise<string> }) => Promise<EmbeddedCheckout>
}

declare global {
  interface Window {
    Stripe?: StripeFactory
  }
}

let stripeJs: Promise<StripeFactory> | undefined

/** Stripe.js, added once per page. */
const loadStripe = () =>
  (stripeJs ??= new Promise<StripeFactory>((resolve, reject) => {
    if (window.Stripe) return resolve(window.Stripe)
    const script = document.createElement("script")
    script.src = STRIPE_JS
    script.addEventListener("load", () => (window.Stripe ? resolve(window.Stripe) : reject(new Error())))
    script.addEventListener("error", () => reject(new Error()))
    document.head.append(script)
  }))

/** Stripe allows one Embedded Checkout per page, so each waits for the one before it to be destroyed. */
let previous: Promise<void> = Promise.resolve()

/**
 * Stripe's Embedded Checkout for the quote (the session from `/q/<id>/checkout`, src/checkout.ts). Paying sends the
 * browser back to the page with `?session_id=`, which the Worker settles before showing the order.
 */
export const Checkout = ({ quoteId, publishableKey }: { quoteId: string; publishableKey: string }) => {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let checkout: EmbeddedCheckout | undefined
    let live = true
    let release = () => {}

    const turn = previous
    previous = new Promise((resolve) => (release = resolve))

    void (async () => {
      try {
        await turn

        if (!live) return release()
        const stripe = (await loadStripe())(publishableKey)

        const created = await stripe.createEmbeddedCheckoutPage({
          fetchClientSecret: async () => {
            const response = await fetch(`/q/${quoteId}/checkout`, { method: "POST" })

            if (response.status === 409) {
              // SAFETY: a refused checkout answers `{ error }` (409), src/session.ts.
              throw new Error(((await response.json()) as { error: string }).error)
            }

            if (!response.ok) throw new Error("")

            // SAFETY: `/q/<id>/checkout` answers `{ client_secret }` when it answers 200, src/session.ts.
            return ((await response.json()) as { client_secret: string }).client_secret
          }
        })

        if (!live) {
          created.destroy()

          return release()
        }

        checkout = created

        if (host.current) created.mount(host.current)
      } catch (failure) {
        release()

        if (live) {
          setError(
            failure instanceof Error && failure.message
              ? failure.message
              : "Card payment didn't load. Reload the page to try again."
          )
        }
      }
    })()

    return () => {
      live = false

      if (checkout) {
        checkout.destroy()
        release()
      }
    }
  }, [quoteId, publishableKey])

  return (
    <>
      {error ? (
        <p id="checkout-error" role="alert" className="m-0 border-plasma border-l-2 bg-oxblood/40 px-4 py-3 text-sm">
          {error}
        </p>
      ) : null}
      <div id="checkout" ref={host} className="overflow-hidden rounded-sm bg-white" />
    </>
  )
}
