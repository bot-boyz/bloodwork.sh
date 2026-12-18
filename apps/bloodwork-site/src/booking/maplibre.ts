// MapLibre over the Protomaps basemap we host (`<mapsBase>/us.pmtiles`, read by byte range through the `pmtiles://`
// protocol), with glyphs and sprites from the same place, so no request leaves bloodwork.sh. Its own chunk: only
// SiteMap's effect imports it. MapLibre's stylesheet isn't imported (the site has one inline stylesheet, and a chunk's
// CSS would join it on every page); the few rules the map needs are SiteMap's classes.
import { layers, namedFlavor } from "@protomaps/basemaps"
import { addProtocol, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type StyleSpecification } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import { Protocol } from "pmtiles"
import type { LiveMap, NumberedSite } from "./SiteMap"

interface Options {
  readonly sites: ReadonlyArray<NumberedSite>
  readonly styleUrl: string | undefined
  readonly mapsBase: string
  readonly onSelect: (siteCode: string) => void
}

let registered = false

/** Protomaps' dark flavor, pulled toward the Bloodwork palette: void earth, crypt land use, muted roads. */
const flavor = {
  ...namedFlavor("dark"),
  background: "#0a0606",
  earth: "#0f0a0a",
  water: "#1a1213",
  park_a: "#140e0e",
  park_b: "#140e0e",
  wood_a: "#140e0e",
  wood_b: "#140e0e",
  hospital: "#2a0a0e",
  buildings: "#1a1314"
}

/** `mapsBase` as an absolute URL. MapLibre needs one; templates go after it, since URL would escape their braces. */
const absolute = (mapsBase: string) => new URL(mapsBase, globalThis.location.href).href.replace(/\/$/, "")

const protomapsStyle = (mapsBase: string): StyleSpecification => ({
  version: 8,
  glyphs: `${absolute(mapsBase)}/fonts/{fontstack}/{range}.pbf`,
  sprite: `${absolute(mapsBase)}/sprites/dark`,
  sources: {
    protomaps: { type: "vector", url: `pmtiles://${absolute(mapsBase)}/us.pmtiles` }
  },
  layers: layers("protomaps", flavor, { lang: "en" })
})

const pinElement = (number: number) => {
  const pin = document.createElement("button")
  pin.type = "button"
  pin.tabIndex = -1
  pin.textContent = String(number)
  pin.style.cssText =
    "width:24px;height:24px;display:flex;align-items:center;justify-content:center;font:12px/1 var(--font-mono);border:1px solid var(--ash);background:var(--void);color:var(--bone);cursor:pointer;padding:0"

  return pin
}

export const mountMap = async (element: HTMLElement, options: Options): Promise<LiveMap> => {
  if (!registered) {
    setWorkerUrl(workerUrl)
    addProtocol("pmtiles", new Protocol().tile)
    registered = true
  }

  const map = new MapLibre({
    container: element,
    style: options.styleUrl ?? protomapsStyle(options.mapsBase),
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchZoomRotate: true,
    cooperativeGestures: true
  })

  map.touchZoomRotate.disableRotation()

  const bounds = new LngLatBounds()
  const pins = new Map<string, HTMLButtonElement>()

  for (const { site, number } of options.sites) {
    const pin = pinElement(number)
    pin.addEventListener("click", () => options.onSelect(site.site_code))
    pins.set(site.site_code, pin)
    new Marker({ element: pin }).setLngLat([site.lng, site.lat]).addTo(map)
    bounds.extend([site.lng, site.lat])
  }

  map.fitBounds(bounds, { padding: 36, maxZoom: 14, animate: false })
  await new Promise<void>((resolve) => map.once("load", () => resolve()))

  return {
    highlight: (active, selected) => {
      for (const [code, pin] of pins) {
        const on = code === active || code === selected
        pin.style.background = on ? "var(--arterial)" : "var(--void)"
        pin.style.color = on ? "var(--void)" : "var(--bone)"
        pin.style.borderColor = on ? "var(--arterial)" : "var(--ash)"
        pin.style.zIndex = on ? "2" : "1"
      }
    },
    remove: () => map.remove()
  }
}
