// The centers on a map, numbered as the picker lists them. The server and the first client render draw them as pins
// on a plain SVG laid out from lat/lng; after hydration, if the Protomaps tiles answer (`<mapsBase>/us.pmtiles`),
// MapLibre (./maplibre.ts, its own chunk, imported only here and only in an effect) draws the real map over it. So
// a dev stack without tiles, a host that blocks them, or a slow network still shows where the centers are.
import * as React from "react"
import type { PickerSite } from "./types"

export interface NumberedSite {
  readonly site: PickerSite
  readonly number: number
}

export interface SiteMapProps {
  readonly sites: ReadonlyArray<NumberedSite>
  /** The site the pointer or focus is on in the list. */
  readonly active?: string | undefined
  /** The site of the chosen time. */
  readonly selected?: string | undefined
  readonly onSelect: (siteCode: string) => void
  readonly styleUrl?: string | undefined
  readonly mapsBase?: string | undefined
}

/** The handle ./maplibre.ts returns, so pins can be restyled without rebuilding the map. */
export interface LiveMap {
  readonly highlight: (active: string | undefined, selected: string | undefined) => void
  readonly remove: () => void
}

const VIEW = { width: 400, height: 260, pad: 28 }

/** An equirectangular layout scaled by the latitude's cosine, so a few miles look like a few miles. */
const layout = (sites: ReadonlyArray<NumberedSite>) => {
  const lats = sites.map(({ site }) => site.lat)
  const lngs = sites.map(({ site }) => site.lng)
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2
  const kx = Math.cos((midLat * Math.PI) / 180)
  const spanX = Math.max((Math.max(...lngs) - Math.min(...lngs)) * kx, 0.01)
  const spanY = Math.max(Math.max(...lats) - Math.min(...lats), 0.01)
  const scale = Math.min((VIEW.width - VIEW.pad * 2) / spanX, (VIEW.height - VIEW.pad * 2) / spanY)
  const offsetX = (VIEW.width - spanX * scale) / 2
  const offsetY = (VIEW.height - spanY * scale) / 2

  return sites.map((s) => ({
    ...s,
    x: offsetX + (s.site.lng - Math.min(...lngs)) * kx * scale,
    y: offsetY + (Math.max(...lats) - s.site.lat) * scale
  }))
}

// `latest` is read by the map's effect, which rebuilds only when the set of centers changes (`key`), not on every
// render.
export function SiteMap({ sites, active, selected, onSelect, styleUrl, mapsBase = "/maps" }: SiteMapProps) {
  const container = React.useRef<HTMLDivElement>(null)
  const live = React.useRef<LiveMap | undefined>(undefined)
  const [loaded, setLoaded] = React.useState(false)
  const latest = React.useRef({ onSelect, sites })

  React.useLayoutEffect(() => {
    latest.current = { onSelect, sites }
  })

  const key = sites.map(({ site }) => site.site_code).join(",")

  React.useEffect(() => {
    let cancelled = false
    const element = container.current
    const { sites: shown } = latest.current

    if (!element || shown.length === 0) return

    const start = async () => {
      if (!styleUrl) {
        const probe = await fetch(`${mapsBase}/us.pmtiles`, { headers: { range: "bytes=0-126" } }).catch(() => null)

        if (!probe || (probe.status !== 206 && probe.status !== 200)) return
      }

      const { mountMap } = await import("./maplibre")

      if (cancelled) return

      const map = await mountMap(element, {
        sites: shown,
        styleUrl,
        mapsBase,
        onSelect: (code) => latest.current.onSelect(code)
      })

      if (cancelled) {
        map.remove()

        return
      }

      live.current = map
      setLoaded(true)
    }

    void start().catch(() => console.warn("The map didn't load; the plain one stays."))

    return () => {
      cancelled = true
      live.current?.remove()
      live.current = undefined
      setLoaded(false)
    }
  }, [key, styleUrl, mapsBase])

  React.useEffect(() => live.current?.highlight(active, selected), [active, selected, loaded])

  const pins = sites.length > 0 ? layout(sites) : []

  return (
    <figure className="m-0 flex flex-col gap-1">
      <div className="relative aspect-[400/260] w-full overflow-hidden border border-vein bg-crypt">
        <svg
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          className="absolute inset-0 size-full"
          role="img"
          aria-label={`Map of ${sites.length} centers, numbered as listed`}
        >
          <defs>
            <pattern id="site-map-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--vein)" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width={VIEW.width} height={VIEW.height} fill="url(#site-map-grid)" />
          {pins.map(({ site, number, x, y }) => {
            const on = site.site_code === active || site.site_code === selected

            return (
              <g
                key={site.site_code}
                transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
                onClick={() => onSelect(site.site_code)}
                className="cursor-pointer"
              >
                <rect
                  x="-11"
                  y="-11"
                  width="22"
                  height="22"
                  fill={on ? "var(--arterial)" : "var(--void)"}
                  stroke={on ? "var(--arterial)" : "var(--ash)"}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="font-mono text-[12px]"
                  fill={on ? "var(--void)" : "var(--bone)"}
                >
                  {number}
                </text>
              </g>
            )
          })}
        </svg>
        <div
          ref={container}
          aria-hidden="true"
          data-loaded={loaded || undefined}
          className="absolute inset-0 opacity-0 transition-opacity duration-300 data-[loaded]:opacity-100 [&_.maplibregl-canvas]:absolute [&_.maplibregl-canvas]:top-0 [&_.maplibregl-canvas]:left-0 [&_.maplibregl-canvas-container]:size-full [&_.maplibregl-marker]:absolute [&_.maplibregl-marker]:top-0 [&_.maplibregl-marker]:left-0"
        />
      </div>
      <figcaption className="font-mono text-[11px] text-ash">
        {loaded ? (
          <>
            <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer" className="hover:text-bone">
              Protomaps
            </a>{" "}
            ©{" "}
            <a
              href="https://openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-bone"
            >
              OpenStreetMap
            </a>
          </>
        ) : (
          "Centers by position, north up."
        )}
      </figcaption>
    </figure>
  )
}
