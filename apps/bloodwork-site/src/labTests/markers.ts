// Every test and panel Quest and Labcorp run that quote can order, from Junction's whole catalog (markers.json, which
// apps/bloodwork's scripts/sync-tests.ts writes): the /tests and /panels lists under their pages' own tables. Apart
// from catalog.ts, so only those two pages' chunks carry it.

import type { Entry } from "./list"
import data from "./markers.json"
import type { MarkerRow } from "./snapshot"

// SAFETY: sync-tests writes markers.json as `MarkerRow`s; JSON's inferred `lab` is a string.
const MARKERS = data as ReadonlyArray<MarkerRow>

/** The index's rows: /panels lists the labs' panels, /tests everything else. */
export const markersOf = (kind: Entry["kind"]) => MARKERS.filter((marker) => marker.panel === (kind === "panel"))
