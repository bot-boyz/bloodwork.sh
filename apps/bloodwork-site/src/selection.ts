// The reels' agent and marker, shared by the reels, the setup prompt, the sticky copy button and the rack: one
// module-level store read through useSyncExternalStore. The server and the first client render both see DEFAULT, so
// hydration matches; anything that changes it runs in the browser after that.

import { useSyncExternalStore } from "react"
import type { AgentId, MarkerId } from "./content"

export type Selection = { readonly agent: AgentId; readonly marker: MarkerId }

export const DEFAULT_SELECTION: Selection = { agent: "claude", marker: "apob" }

let current = DEFAULT_SELECTION

const listeners = new Set<() => void>()

const set = (next: Selection) => {
  if (next.agent === current.agent && next.marker === current.marker) return
  current = next

  for (const listener of listeners) listener()
}

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

export const getSelection = (): Selection => current

export const selectAgent = (agent: AgentId): void => set({ ...current, agent })

export const selectMarker = (marker: MarkerId): void => set({ ...current, marker })

export const useSelection = (): Selection => useSyncExternalStore(subscribe, getSelection, () => DEFAULT_SELECTION)
