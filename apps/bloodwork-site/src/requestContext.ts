// What the Worker (apps/bloodwork/src/site.ts) hands Start with each request it renders: on a quote's page (/q/<id>) the
// quote's state (routes/q.$qid.tsx, built by apps/bloodwork's src/session.ts).

import handler from "@tanstack/react-start/server-entry"
import type { QuotePage } from "./quote/types"

export type RequestContext = { readonly quote?: QuotePage }

declare module "@tanstack/react-router" {
  interface Register {
    server: { requestContext: RequestContext | undefined }
  }
}

/** Renders `request` through Start's request handler with the Worker's context. */
export const render = (request: Request, context: RequestContext) => handler.fetch(request, { context })
