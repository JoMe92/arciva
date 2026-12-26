import { useSyncExternalStore } from 'react'
import { useAi } from '../ai/useAi'
import { computeLayout } from '../../shared/hooks/useCompactLayout'
import { setAgentOpen, useAgentOpen } from './agentStore'

const KEY = 'assistant:width'
export const DEFAULT_WIDTH = 380
export const MIN_WIDTH = 320
/** From here on the page makes room for the chat, as in `index.css`. */
const BESIDE_FROM = 1280

/** Half of the screen is the most, so that the page stays usable beside it. */
export const maxWidth = () => Math.max(MIN_WIDTH, Math.floor(window.innerWidth / 2))
const fit = (wanted: number) => Math.round(Math.min(maxWidth(), Math.max(MIN_WIDTH, wanted)))

// The wish of the user, which a smaller window limits but does not change.
let wanted = Number(window.localStorage.getItem(KEY)) || DEFAULT_WIDTH
let full = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())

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
  tell()
}
export const useAgentWidth = () => useSyncExternalStore(subscribe, () => fit(wanted))
export const useMaxAgentWidth = () => useSyncExternalStore(subscribe, maxWidth)

/** Whether the chat fills the whole screen. */
export function setAgentFull(next: boolean) {
  full = next
  tell()
}
export const isAgentFull = () => full
export const useAgentFull = () => useSyncExternalStore(subscribe, () => full)

/** Before the chat leads somewhere, so that the user sees the place. */
export function uncoverPage(compact: boolean) {
  if (compact) setAgentOpen(false)
  else setAgentFull(false)
}

const roomBeside = () =>
  window.innerWidth < BESIDE_FROM || computeLayout(window.innerWidth, window.innerHeight).short
    ? null
    : window.innerWidth - fit(wanted)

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
