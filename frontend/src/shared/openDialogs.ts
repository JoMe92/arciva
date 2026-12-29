import { useEffect, useId, useSyncExternalStore, type RefObject } from 'react'

/**
 * The dialogs that are open, so that the assistant can stay beside them and knows what they are
 * about. `ModalShell` and `OverlayDialog` report themselves.
 */
export type OpenDialog = {
  title: string
  /** Asks before something is lost. Nothing else works until it is answered. */
  question: boolean
  panel: RefObject<HTMLElement | null>
}

/** In the order in which they were opened. */
const dialogs = new Map<string, OpenDialog>()
let top: OpenDialog | null = null
/** What `SectionNav` marks, by its element. */
const parts = new Map<Element, string>()
const listeners = new Set<() => void>()

function tell() {
  top = [...dialogs.values()].at(-1) ?? null
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The one that nothing else covers. */
export const topDialog = () => top
export const useTopDialog = () => useSyncExternalStore(subscribe, topDialog)

export function useReportDialog(
  title: string,
  question: boolean,
  panel: RefObject<HTMLElement | null>
) {
  const id = useId()
  useEffect(() => {
    // One that is known already keeps its place, also if its title changes.
    dialogs.set(id, { title, question, panel })
    tell()
  }, [id, title, question, panel])
  useEffect(
    () => () => {
      dialogs.delete(id)
      tell()
    },
    [id]
  )
}

/** The part of a long dialog that is read right now. */
export function useReportPart(nav: RefObject<Element | null>, label: string | undefined) {
  useEffect(() => {
    const element = nav.current
    if (!element || !label) return
    parts.set(element, label)
    tell()
    return () => {
      parts.delete(element)
      tell()
    }
  }, [nav, label])
}
/** Of the dialog that nothing else covers. */
export const openPart = () =>
  [...parts].find(([nav]) => top?.panel.current?.contains(nav))?.[1] ?? null
export const useOpenPart = () => useSyncExternalStore(subscribe, openPart)
