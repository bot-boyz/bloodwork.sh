// Stripe in test mode for the e2es: API calls with `BLOODWORK_STRIPE_SECRET_KEY` from the root .env (refused unless
// it's a test key), and Stripe-Signature headers for webhook events we post ourselves (no Stripe CLI).
import { createHmac } from "node:crypto"

type Product = "BLOODWORK"

/** Stripe's form encoding: nested objects and arrays as `a[b][0]=…`. */
const encode = (params: object, prefix = "", into = new URLSearchParams()) => {
  for (const [name, value] of Object.entries(params)) {
    const field = prefix ? `${prefix}[${name}]` : name

    if (value !== null && typeof value === "object") encode(value, field, into)
    else if (value !== undefined) into.append(field, String(value))
  }

  return into
}

/**
 * The product's test-mode Stripe, with its `<PRODUCT>_STRIPE_*` from the root .env: `api` makes one API call (throwing on
 * Stripe's error), and `signature` makes a Stripe-Signature header for a body, as Stripe signs a webhook delivery with
 * the endpoint's secret.
 */
export const stripeFor = (product: Product) => {
  const key = () => {
    const secret = process.env[`${product}_STRIPE_SECRET_KEY`] ?? ""

    if (!secret.startsWith("sk_test_"))
      throw new Error(`The e2es run Stripe in test mode only: ${product}_STRIPE_SECRET_KEY must be sk_test_…`)

    return secret
  }

  const api = async (method: "GET" | "POST", path: string, params: object = {}): Promise<any> => {
    const query = encode(params).toString()

    const response = await fetch(`https://api.stripe.com/v1/${path}${method === "GET" && query ? `?${query}` : ""}`, {
      method,
      headers: {
        authorization: `Bearer ${key()}`,
        "stripe-version": "2026-08-26.dahlia",
        ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {})
      },
      ...(method === "POST" ? { body: query } : {})
    })

    const body = await response.json()

    if (!response.ok) throw new Error(`Stripe ${method} ${path}: ${body.error?.message}`)

    return body
  }

  const signature = (body: string, secret = process.env[`${product}_STRIPE_WEBHOOK_SECRET`] ?? "") => {
    const at = Math.floor(Date.now() / 1000)

    return `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`
  }

  return { api, signature }
}
