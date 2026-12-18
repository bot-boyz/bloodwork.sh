// Splits IBM's Plex web subsets (brand/fonts/plex/, from the @ibm/plex distribution) into the files the site serves
// (src/fonts/), so a page downloads only the glyphs it shows: each Latin-1 subset becomes `-Basic` (ASCII and the
// punctuation the copy uses) and `-Latin1` (the rest), and Mono's Pi subset becomes `-Pi` (arrows, ✓ and the rest)
// and `-Box` (box drawing and blocks); Sans's Pi subset is served as one file. It also writes src/fonts/faces.css,
// which globals.css imports (so Vite hashes the files' names), declaring each file with its range, so the browser
// fetches a file only when the page has a character in it. Hinting is dropped (a quarter of each file; only Windows at
// small sizes uses it) and every OpenType feature kept (tabular figures among them). Needs uv (fonttools runs through
// uvx). Run: `bun run fonts`.

import { $ } from "bun"

const dir = import.meta.dir

// Sans's Pi subset; Mono's is the same plus a few arrows.
const SANS_PI =
  "U+03C0,U+2000-200D,U+2010-2012,U+2015,U+2032-2033,U+2070,U+2074-2079,U+2080-2089,U+2113,U+2116,U+2190-2199,U+2248,U+2260,U+2264-2265,U+25CA,U+2713,U+274C"

// The served ranges; together each pair covers its source subset exactly.
const RANGES = {
  basic: "U+0020-007E,U+00A0,U+00B7,U+00D7,U+2013-2014,U+2018-2019,U+201C-201D,U+2026",
  latin1:
    "U+00A1-00B6,U+00B8-00D6,U+00D8-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+201A,U+201E,U+2020-2022,U+2030,U+2039-203A,U+2044,U+20AC,U+2122,U+2212,U+FB01-FB02",
  sansPi: SANS_PI,
  pi: SANS_PI.replace("U+2190-2199", "U+2190-2199,U+21A9-21AA,U+21B0-21B3"),
  box: "U+2500-259F"
} as const

// Each face's family and weight.
const FACES = {
  "Sans-Regular": ["IBM Plex Sans", 400],
  "Sans-Medium": ["IBM Plex Sans", 500],
  "Sans-SemiBold": ["IBM Plex Sans", 600],
  "Mono-Regular": ["IBM Plex Mono", 400],
  "Mono-Medium": ["IBM Plex Mono", 500]
} as const

type Face = keyof typeof FACES

// Each served file: its face, the subset it's cut from, its name's suffix and its range.
const SPLITS: ReadonlyArray<
  readonly [face: Face, source: "Latin1" | "Pi", suffix: string, range: keyof typeof RANGES]
> = [
  ...(["Sans-Regular", "Sans-Medium", "Sans-SemiBold", "Mono-Regular", "Mono-Medium"] as const).flatMap(
    (face) =>
      [
        [face, "Latin1", "Basic", "basic"],
        [face, "Latin1", "Latin1", "latin1"]
      ] as const
  ),
  ...(["Mono-Regular", "Mono-Medium"] as const).flatMap(
    (face) =>
      [
        [face, "Pi", "Pi", "pi"],
        [face, "Pi", "Box", "box"]
      ] as const
  ),
  // Sans's Pi subset has no box drawing: one file.
  ["Sans-Regular", "Pi", "Pi", "sansPi"]
]

const out = `${dir}/../src/fonts`

await Promise.all(
  SPLITS.map(([face, source, suffix, range]) =>
    $`uvx --with brotli --from fonttools pyftsubset ${`${dir}/fonts/plex/IBMPlex${face}-${source}.woff2`} --unicodes=${RANGES[range]} --layout-features=${"*"} --no-hinting --flavor=woff2 --output-file=${`${out}/IBMPlex${face}-${suffix}.woff2`}`.quiet()
  )
)

const faces = SPLITS.map(([face, , suffix, range]) => {
  const [family, weight] = FACES[face]

  return `@font-face {
  font-family: "${family}";
  font-style: normal;
  font-weight: ${weight};
  font-display: swap;
  src: url("./IBMPlex${face}-${suffix}.woff2") format("woff2");
  unicode-range: ${RANGES[range].replaceAll(",", ", ")};
}
`
})

await Bun.write(`${out}/faces.css`, `/* Written by brand/fonts.ts (bun run fonts). */\n${faces.join("")}`)

console.log(`fonts: ${SPLITS.length} files and faces.css in src/fonts/`)
