import { useSyncExternalStore } from 'react'

let load: (() => void) | null = null
const listeners = new Set<() => void>()

/** Called when the browser has a new version of Arciva, but still shows the old one. */
export function announceNewVersion(reload: () => void) {
  load = reload
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Loads the new version, or null while this is the latest one. */
export const useNewVersion = () => useSyncExternalStore(subscribe, () => load)
