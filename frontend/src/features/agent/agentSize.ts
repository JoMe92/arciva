import { useSyncExternalStore } from 'react'
import { useAi } from '../ai/useAi'
import { getLayout, subscribeLayout, widthAtDefaultFont } from '../../shared/hooks/useCompactLayout'
import { useAgentOpen } from './agentStore'

const KEY = 'assistant:width'
const SPLIT_KEY = 'assistant:split'
export const DEFAULT_WIDTH = 380
export const MIN_WIDTH = 320

/** Half of the screen is the most, so that the page stays usable beside it. */
export const maxWidth = () => Math.max(MIN_WIDTH, Math.floor(window.innerWidth / 2))
const fit = (wanted: number) => Math.round(Math.min(maxWidth(), Math.max(MIN_WIDTH, wanted)))

// The wish of the user, which a smaller window limits but does not change.
let wanted = Number(window.localStorage.getItem(KEY)) || DEFAULT_WIDTH
// Half for the chat and half for the page. The width from before comes back afterwards.
let split = window.localStorage.getItem(SPLIT_KEY) === 'on'
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const width = () => (split ? maxWidth() : fit(wanted))

function subscribe(listener: () => void) {
  listeners.add(listener)
  const unsubscribe = subscribeLayout(listener)
  return () => {
    listeners.delete(listener)
    unsubscribe()
  }
}

export function setAgentWidth(next: number) {
  wanted = fit(next)
  window.localStorage.setItem(KEY, String(wanted))
  // Whoever drags the edge wants this width, not the half.
  setAgentSplit(false)
}
export const useAgentWidth = () => useSyncExternalStore(subscribe, width)
export const useMaxAgentWidth = () => useSyncExternalStore(subscribe, maxWidth)

/** Whether the chat and the page share the screen half and half. */
export function setAgentSplit(next: boolean) {
  split = next
  if (next) window.localStorage.setItem(SPLIT_KEY, 'on')
  else window.localStorage.removeItem(SPLIT_KEY)
  tell()
}
export const useAgentSplit = () => useSyncExternalStore(subscribe, () => split)

// Keep the panel measurements in pixels. Only the space for words scales with the font.
function useAvailableWidth<T>(measure: (room: number, beside: boolean) => T): T {
  const open = useAgentOpen()
  const enabled = useAi().data?.enabled
  return useSyncExternalStore(subscribe, () => {
    const beside = open && Boolean(enabled) && !getLayout().compact
    return measure(window.innerWidth - (beside ? width() : 0), beside)
  })
}

/** The width the chat leaves for the page. Null while it takes nothing away. */
export function useRoomBesideAgent(): number | null {
  return useAvailableWidth((room, beside) => (beside ? room : null))
}

/** Whether a header beside the chat has no room for all of its names. */
export function useNarrowPage(): boolean {
  return useAvailableWidth((room, beside) => beside && widthAtDefaultFont(room) < 1180)
}

/** Width at the usual text size. Subtract the actual width of the chat before scaling. */
export function usePageFrom(width: number): boolean {
  return useAvailableWidth((room) => widthAtDefaultFont(room) >= width)
}
