import { useEffect, useSyncExternalStore } from 'react'

/**
 * Whether the installed renderer knows the films. Version 0.7 would draw its simple grain
 * instead, so that preview and export differ. The films came together with the looks.
 */
let known: boolean | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function load() {
  loading ??= import('@JoMe92/quickfix-renderer/quickfix_renderer.js')
    .then(({ QuickFixRenderer }) => {
      known = 'set_look_lut' in QuickFixRenderer.prototype
      listeners.forEach((listener) => listener())
    })
    .catch((error) => {
      loading = null
      console.error('The renderer could not be loaded', error)
    })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Null until it is known. */
export function useKnowsFilms(): boolean | null {
  useEffect(load, [])
  return useSyncExternalStore(subscribe, () => known)
}
