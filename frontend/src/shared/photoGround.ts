import { useSyncExternalStore } from 'react'

/** What lies around an open photo. By itself, it follows the theme. See `index.css`. */
export type PhotoGround = 'auto' | 'light' | 'medium' | 'dark'

/** A working view can fill the window. Only hiding its controls switches to black. */
export const photoGroundClass = (photoOnly = false) =>
  photoOnly ? 'bg-photo-fullscreen' : 'bg-photo-ground'

const KEY = 'arciva-photo-ground'
const listeners = new Set<() => void>()
/** Without storage, the choice lasts until the page is closed. */
let chosen: PhotoGround | undefined

const isGround = (value: unknown): value is PhotoGround =>
  value === 'light' || value === 'medium' || value === 'dark'

const show = (ground: PhotoGround) => {
  document.documentElement.dataset.photoGround = ground
}

function current(): PhotoGround {
  if (chosen === undefined) {
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(KEY)
    } catch {
      // Not allowed in this browser.
    }
    chosen = isGround(stored) ? stored : 'auto'
  }
  return chosen
}

export const applyPhotoGround = () => show(current())

export function setPhotoGround(ground: PhotoGround) {
  chosen = ground
  try {
    window.localStorage.setItem(KEY, ground)
  } catch {
    // See above.
  }
  show(ground)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const usePhotoGround = () => useSyncExternalStore(subscribe, current)
