import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { AgentContext } from '../../shared/api/agent'

/** What the page shows, so that "this photo" has a meaning. */
export type PageContext = AgentContext & {
  /** Names it for the user. */
  label?: string
}

const NOTHING: PageContext = {}
let open = false
let settingsOpen = false
let pointAt: string[][] | null = null
let news: 'working' | 'finished' | null = null
let context = NOTHING
let draft = ''
let asked = 0
const listeners = new Set<() => void>()
const changeListeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const tell = () => listeners.forEach((listener) => listener())

export function setAgentOpen(next: boolean) {
  open = next
  if (next && news === 'finished') news = null
  tell()
}
/** Opens the chat with the beginning of a request, which the user finishes. */
export function askInAgent(text = '') {
  if (text) draft = text
  asked += 1
  setAgentOpen(true)
}
/** What is written in the chat but not sent. It stays when the chat is closed. */
export const useDraft = () => useSyncExternalStore(subscribe, () => draft)
export function setDraft(text: string) {
  draft = text
  tell()
}
/** Changes whenever the page leads somebody to the field for the request. */
export const useAsked = () => useSyncExternalStore(subscribe, () => asked)
export const isAgentOpen = () => open

/** Shows the settings on whatever page is open. */
export function setAgentSettings(next: boolean) {
  settingsOpen = next
  tell()
}
export const useAgentSettings = () => useSyncExternalStore(subscribe, () => settingsOpen)

/** Highlights what the user has to press. */
export function setPointAt(steps: string[][] | null) {
  pointAt = steps
  tell()
}
export const usePointAt = () => useSyncExternalStore(subscribe, () => pointAt)

/** What the button says while the chat is closed. */
export function setAgentNews(next: typeof news) {
  if (news === next) return
  news = next
  tell()
}
export const useAgentNews = () => useSyncExternalStore(subscribe, () => news)
export const useAgentOpen = () => useSyncExternalStore(subscribe, () => open)
export const usePageContext = () => useSyncExternalStore(subscribe, () => context)

/** Tells the assistant what the page shows. Null for lists inside of a dialog. */
export function useTellAgent(page: PageContext | null) {
  const { project_id, photo_id, selected, label } = page ?? NOTHING
  const ids = selected?.join()
  const silent = !page
  useEffect(() => {
    if (silent) return
    const own = { project_id, photo_id, selected: ids ? ids.split(',') : undefined, label }
    context = own
    tell()
    return () => {
      // The next page may have said something already.
      if (context !== own) return
      context = NOTHING
      tell()
    }
  }, [project_id, photo_id, ids, label, silent])
}

export const agentChangedSomething = () => changeListeners.forEach((listener) => listener())

/** Calls back when the assistant has changed photos or projects. */
export function useAgentChanges(onChange: () => void) {
  const callback = useRef(onChange)
  useEffect(() => {
    callback.current = onChange
  }, [onChange])
  useEffect(() => {
    const listener = () => callback.current()
    changeListeners.add(listener)
    return () => {
      changeListeners.delete(listener)
    }
  }, [])
}
