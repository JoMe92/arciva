import { useSyncExternalStore } from 'react'

/** In px with letters of the usual size. It grows with them, like the `lg:` of Tailwind. */
export const COMPACT_MAX_WIDTH = 1024
const USUAL_LETTERS = 16
export const SHORT_MAX_HEIGHT = 500

export type LayoutInfo = {
  /** Touch-first single-column layout: phones in any orientation and portrait tablets. */
  compact: boolean
  /** Too little height for a bottom bar, for example a phone in landscape. */
  short: boolean
}

export function computeLayout(width: number, height: number, letters = USUAL_LETTERS): LayoutInfo {
  const short = height < SHORT_MAX_HEIGHT
  return { compact: (width * USUAL_LETTERS) / letters < COMPACT_MAX_WIDTH || short, short }
}

const layouts: Record<string, LayoutInfo> = {}
const SERVER_LAYOUT: LayoutInfo = { compact: false, short: false }

// What the user has set as the size of letters in the browser. Read once, as every page asks for
// the layout often, and reading it makes the browser calculate the styles.
let letters = 0
const sizeOfLetters = () =>
  (letters ||= parseFloat(getComputedStyle(document.documentElement).fontSize) || USUAL_LETTERS)

/** The layout right now, where there is no component to ask with `useCompactLayout`. */
export function getLayout(): LayoutInfo {
  const next = computeLayout(window.innerWidth, window.innerHeight, sizeOfLetters())
  const key = `${next.compact}-${next.short}`
  // useSyncExternalStore compares by identity, so equal layouts share one object.
  return (layouts[key] ??= next)
}

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  window.addEventListener('orientationchange', onChange)
  return () => {
    window.removeEventListener('resize', onChange)
    window.removeEventListener('orientationchange', onChange)
  }
}

/** The single source of truth for which layout a page should render. */
export function useCompactLayout(): LayoutInfo {
  return useSyncExternalStore(subscribe, getLayout, () => SERVER_LAYOUT)
}
