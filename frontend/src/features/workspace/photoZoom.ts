import { useSyncExternalStore } from 'react'

/** The zoom of the open photo, for tools beside it. Null while there is no photo to zoom. */
type PhotoZoom = {
  /** Every pixel of the photo is one of the screen, or more. */
  showsPixels: boolean
  /** The photo is still shown with fewer pixels than it has. */
  loading: boolean
  /** Shows all pixels of the middle, or the whole photo. */
  show: (pixels: boolean) => void
} | null

let zoom: PhotoZoom = null
const listeners = new Set<() => void>()

export function tellPhotoZoom(next: PhotoZoom) {
  if (next === zoom) return
  zoom = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const usePhotoZoom = (): PhotoZoom => useSyncExternalStore(subscribe, () => zoom)
