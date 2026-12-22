import { useSyncExternalStore } from 'react'

export const COMPACT_MAX_WIDTH = 1024
export const SHORT_MAX_HEIGHT = 500

export type LayoutInfo = {
  /** Touch-first single-column layout: phones in any orientation and portrait tablets. */
  compact: boolean
  /** Too little height for a bottom bar, for example a phone in landscape. */
  short: boolean
}

export function computeLayout(width: number, height: number): LayoutInfo {
  const short = height < SHORT_MAX_HEIGHT
  return { compact: width < COMPACT_MAX_WIDTH || short, short }
}

const layouts: Record<string, LayoutInfo> = {}
const SERVER_LAYOUT: LayoutInfo = { compact: false, short: false }

// useSyncExternalStore compares by identity, so equal layouts share one object.
function getSnapshot(): LayoutInfo {
  const next = computeLayout(window.innerWidth, window.innerHeight)
  const key = `${next.compact}-${next.short}`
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
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_LAYOUT)
}
