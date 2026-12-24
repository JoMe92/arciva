import { useSyncExternalStore } from 'react'

/** Smallest width of a thumbnail on compact screens, shared by all grids. */
const SIZE_KEY = 'arciva-thumb-size'
const MIN_SIZE = 56
const MAX_SIZE = 240
export const THUMB_SIZES = { small: 64, medium: 96, large: 170 } as const
export type ThumbSize = keyof typeof THUMB_SIZES
export const MIN_COLUMNS = 2

const listeners = new Set<() => void>()
/** Without storage, the size lasts until the page is closed. */
let chosen: number | undefined

function current(): number {
  if (chosen === undefined) {
    let stored = NaN
    try {
      stored = Number(window.localStorage.getItem(SIZE_KEY) ?? NaN)
    } catch {
      // Not allowed in this browser.
    }
    chosen = stored >= MIN_SIZE && stored <= MAX_SIZE ? stored : THUMB_SIZES.medium
  }
  return chosen
}

export function setThumbSize(size: number) {
  chosen = Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)))
  try {
    window.localStorage.setItem(SIZE_KEY, String(chosen))
  } catch {
    // See above.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useThumbSize = () => useSyncExternalStore(subscribe, current)

export function namedThumbSize(size: number): ThumbSize {
  if (size < (THUMB_SIZES.small + THUMB_SIZES.medium) / 2) return 'small'
  return size < (THUMB_SIZES.medium + THUMB_SIZES.large) / 2 ? 'medium' : 'large'
}

/** The size with which this number of columns fits, as far as it is allowed. */
export function thumbSizeFor(columns: number, width: number, gap: number): number {
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.floor((width + gap) / columns - gap)))
}
