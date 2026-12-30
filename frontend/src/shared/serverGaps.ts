import { useSyncExternalStore } from 'react'

/**
 * Lists that show only what this phone has itself, because there was no connection and the app has
 * not kept them. Their numbers are not those of the whole list. A list leaves as soon as it was
 * answered.
 */

export type GapList = 'library' | 'projects' | `project ${string}`

const gaps = new Set<GapList>()
const listeners = new Set<() => void>()

export function noteGap(list: GapList, missing: boolean) {
  if (gaps.has(list) === missing) return
  if (missing) gaps.add(list)
  else gaps.delete(list)
  listeners.forEach((listener) => listener())
}

/** Another account has other lists. */
export function forgetGaps() {
  if (!gaps.size) return
  gaps.clear()
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useServerGap = (list: GapList) => useSyncExternalStore(subscribe, () => gaps.has(list))
export const useAnyServerGap = () => useSyncExternalStore(subscribe, () => gaps.size > 0)
