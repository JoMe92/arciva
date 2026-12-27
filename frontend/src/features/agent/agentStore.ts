import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { AgentContext, SettingsSection } from '../../shared/api/agent'

/** What the page shows, so that "this photo" has a meaning. */
export type PageContext = AgentContext & {
  /** Names it for the user. */
  label?: string
}

/** A request that the server does not have yet. */
export type Unsent = {
  /** The turn gets the same one, so that the request is known if only the answer got lost. */
  id: string
  text: string
  context: AgentContext
  /** What the server calls the example pictures. */
  pictures: string[]
  /** Why it could not be sent. Null while it is on its way. */
  problem: string | null
}

type Level = 'page' | 'over'

const NOTHING: PageContext = {}
let open = false
/** The AI functions are switched on, so there is a chat to open. */
let ready = false
let settings: { section?: SettingsSection } | null = null
/** Settings that a page has opened itself. */
let otherSettings = 0
let pointAt: string[][] | null = null
let news: 'working' | 'finished' | null = null
let context = NOTHING
/** What a page shows, and what lies over it, such as a slideshow. */
const shown: Record<Level, PageContext> = { page: NOTHING, over: NOTHING }
let draft = ''
let asked = 0
let unsent: Unsent[] = []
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
  const begun = draft.trim()
  // What the user has written themselves stays.
  if (text) draft = begun && !begun.includes(text) ? `${begun}\n\n${text}` : text
  asked += 1
  setAgentOpen(true)
}
/** What is written in the chat but not sent. It stays when the chat is closed. */
export const useDraft = () => useSyncExternalStore(subscribe, () => draft)
export function setDraft(text: string) {
  draft = text
  tell()
}
/** Requests that are shown at once and leave when the server has them. They stay here, not in
 *  the chat, which can be closed in the meantime. */
export const useUnsent = () => useSyncExternalStore(subscribe, () => unsent)
export function putUnsent(next: Unsent) {
  const known = unsent.some(({ id }) => id === next.id)
  unsent = known ? unsent.map((old) => (old.id === next.id ? next : old)) : [...unsent, next]
  tell()
}
export function dropUnsent(gone: (request: Unsent) => boolean) {
  unsent = unsent.filter((request) => !gone(request))
  tell()
}
/** For the next account on this device. */
export function forgetRequests() {
  draft = ''
  unsent = []
  tell()
}
/** Changes whenever the page leads somebody to the field for the request. */
export const useAsked = () => useSyncExternalStore(subscribe, () => asked)
export const isAgentOpen = () => open
export function setAgentReady(next: boolean) {
  ready = next
  tell()
}
export const useAgentReady = () => useSyncExternalStore(subscribe, () => ready)
/** Whether the chat is really there, and not only wanted. */
export const useAgentShown = () => useSyncExternalStore(subscribe, () => open && ready)

/** Shows the settings on whatever page is open, and begins at the given part. */
export function setAgentSettings(next: boolean, section?: SettingsSection) {
  settings = next ? { section } : null
  tell()
}
export const useAgentSettings = () => useSyncExternalStore(subscribe, () => settings)
/** While a page shows the settings itself, the assistant leads there instead of opening more. */
export function useOwnSettings(own: boolean) {
  useEffect(() => {
    if (!own) return
    otherSettings += 1
    tell()
    return () => {
      otherSettings -= 1
      tell()
    }
  }, [own])
}
export const useOtherSettings = () => useSyncExternalStore(subscribe, () => otherSettings > 0)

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

function setShown(level: Level, next: PageContext) {
  shown[level] = next
  const { page, over } = shown
  // The project behind is still the one whose edits are meant.
  context = over === NOTHING ? page : { project_id: page.project_id, ...over }
  tell()
}

/** Tells the assistant what the page shows. Null for lists inside of a dialog. Views that
 *  lie over a page say so with `over`, and count until they are closed. */
export function useTellAgent(page: PageContext | null, level: Level = 'page') {
  const { project_id, photo_id, selected, label } = page ?? NOTHING
  // Joining a whole library with each change of the page would take too long.
  const ids = useMemo(() => selected?.join(), [selected])
  const silent = !page
  useEffect(() => {
    if (silent) return
    const own: PageContext = { photo_id, selected: ids ? ids.split(',') : undefined, label }
    if (project_id || level === 'page') own.project_id = project_id
    setShown(level, own)
    return () => {
      // The next page may have said something already.
      if (shown[level] === own) setShown(level, NOTHING)
    }
  }, [project_id, photo_id, ids, label, silent, level])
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
