import { useSyncExternalStore } from 'react'
import { countTones, type PhotoTones } from './photoTones'

/**
 * The pixels of the open photo as it is on the screen. The photo itself has them, and the tools
 * beside it show how bright they are. Null while no photo is open.
 */
type Shown = { image: ImageData | null } | null

let shown: Shown = null
const listeners = new Set<() => void>()

export function tellShownPixels(next: Shown) {
  if (next?.image === shown?.image && Boolean(next) === Boolean(shown)) return
  shown = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const known = new WeakMap<ImageData, PhotoTones>()
/** Several tools show the same tones. */
export function tonesOf(image: ImageData): PhotoTones {
  const tones = known.get(image) ?? countTones(image)
  known.set(image, tones)
  return tones
}

/** `open` says whether there is a photo. Its tones follow once it is loaded. */
export function useShownTones(): { open: boolean; tones: PhotoTones | null } {
  const now = useSyncExternalStore(subscribe, () => shown)
  return { open: Boolean(now), tones: now?.image ? tonesOf(now.image) : null }
}
