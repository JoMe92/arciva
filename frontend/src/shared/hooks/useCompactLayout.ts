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

const readLetters = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize) || USUAL_LETTERS
let letters: number | undefined

/** Compare the room left for words with widths given at the usual font size. */
export function widthAtDefaultFont(width: number, size = letters ?? readLetters()) {
  return (width * USUAL_LETTERS) / size
}

export function computeLayout(width: number, height: number, letters = USUAL_LETTERS): LayoutInfo {
  const short = height < SHORT_MAX_HEIGHT
  return { compact: widthAtDefaultFont(width, letters) < COMPACT_MAX_WIDTH || short, short }
}

const layouts: Record<string, LayoutInfo> = {}
const SERVER_LAYOUT: LayoutInfo = { compact: false, short: false }

/** The layout right now, where there is no component to ask with `useCompactLayout`. */
export function getLayout(): LayoutInfo {
  const next = computeLayout(window.innerWidth, window.innerHeight, letters ?? readLetters())
  const key = `${next.compact}-${next.short}`
  // useSyncExternalStore compares by identity, so equal layouts share one object.
  return (layouts[key] ??= next)
}

const listeners = new Set<() => void>()
let stop: (() => void) | undefined

function watchLayout() {
  // A change of the browser font resizes a rem even when the window stays the same.
  // Share one measurement across the page, including widths beside the chat.
  const rem = document.createElement('span')
  rem.style.cssText = 'position:fixed;top:0;left:0;width:1rem;height:0;visibility:hidden'
  document.body.append(rem)
  letters = readLetters()
  const changed = () => {
    letters = readLetters()
    listeners.forEach((listener) => listener())
  }
  const sizes = new ResizeObserver(changed)
  sizes.observe(rem)
  window.addEventListener('resize', changed)
  window.addEventListener('orientationchange', changed)
  return () => {
    window.removeEventListener('resize', changed)
    window.removeEventListener('orientationchange', changed)
    sizes.disconnect()
    rem.remove()
    letters = undefined
  }
}

export function subscribeLayout(onChange: () => void) {
  if (!listeners.size) stop = watchLayout()
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
    if (!listeners.size) {
      stop?.()
      stop = undefined
    }
  }
}

/** The single source of truth for which layout a page should render. */
export function useCompactLayout(): LayoutInfo {
  return useSyncExternalStore(subscribeLayout, getLayout, () => SERVER_LAYOUT)
}
