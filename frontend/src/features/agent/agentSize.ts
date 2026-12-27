import { useSyncExternalStore } from 'react'
import { useAi } from '../ai/useAi'
import { computeLayout } from '../../shared/hooks/useCompactLayout'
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
  window.addEventListener('resize', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('resize', listener)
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

// Compact layouts give the chat a half of their own, see `index.css`.
const roomBeside = () =>
  computeLayout(window.innerWidth, window.innerHeight).compact ? null : window.innerWidth - width()

/** The width the chat leaves for the page. Null while it takes nothing away. */
export function useRoomBesideAgent(): number | null {
  const open = useAgentOpen()
  const enabled = useAi().data?.enabled
  const room = useSyncExternalStore(subscribe, roomBeside)
  return open && enabled ? room : null
}

/** Whether a header beside the chat has no room for all of its names. */
export function useNarrowPage(): boolean {
  const room = useRoomBesideAgent()
  return room !== null && room < 1180
}

/** Whether the page is that wide, beside the chat or without it. */
export function usePageFrom(width: number): boolean {
  const room = useRoomBesideAgent()
  const wide = useSyncExternalStore(subscribe, () => window.innerWidth >= width)
  return room === null ? wide : room >= width
}
