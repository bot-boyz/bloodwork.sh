// Every page's security headers, which the Worker puts on each HTML response (apps/bloodwork/src/site.ts), allowing
// the page's inline scripts by that response's nonce; every other file gets public/_headers, which repeats the last
// four. `'unsafe-inline'` is for browsers too old for nonces; the rest ignore it. Styles are inline (the stylesheets Start inlines and
// React's style props) and the agents' logos are data: masks. With a Pirsch code, pa.js (pirsch.ts) loads from
// Pirsch's API and sends to it.

/** Where pa.js loads from and sends to. */
export const PIRSCH = "https://api.pirsch.io"

export const securityHeaders = (scriptSources: ReadonlyArray<string>, pirsch: boolean): Record<string, string> => {
  const pirschSource = pirsch ? ` ${PIRSCH}` : ""

  return {
    "Content-Security-Policy": [
      "default-src 'self'",
      `script-src 'self'${pirschSource} ${[...scriptSources, "'unsafe-inline'"].join(" ")}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      `connect-src 'self'${pirschSource}`,
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join("; "),
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Cross-Origin-Opener-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin"
  }
}
