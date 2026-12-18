// The markup, in cents: what quote charges for Junction's estimate (src/quotes.ts) and what bloodwork-site's test pages
// show (scripts/sync-tests.ts prices its snapshot with these). No Worker imports, so a Bun script can use it.

/** Junction's estimate + 10% + $2, in cents, rounded half up. */
export const cardPrice = (estimateCents: number) => Math.floor((estimateCents * 110 + 50) / 100) + 200

/** What a wallet (MPP, x402) pays: 3% off the card price, rounded half up. */
export const walletPrice = (cardCents: number) => Math.floor((cardCents * 97 + 50) / 100)

/**
 * The card price split over an estimate's parts (each test's lab charge, each fee), in proportion to each part's
 * amount, by largest remainder so the lines sum to `cardPrice(total)` exactly.
 */
export const cardLines = (parts: ReadonlyArray<number>, total: number): Array<number> => {
  const card = cardPrice(total)
  const sum = parts.reduce((a, b) => a + b, 0)

  if (sum === 0) return parts.map((_, i) => (i === 0 ? card : 0))
  const exact = parts.map((p) => (p * card) / sum)
  const lines = exact.map(Math.floor)
  let left = card - lines.reduce((a, b) => a + b, 0)

  for (const i of exact.map((e, i) => [e - Math.floor(e), i] as const).toSorted((a, b) => b[0] - a[0])) {
    if (left-- <= 0) break
    lines[i[1]]! += 1
  }

  return lines
}
