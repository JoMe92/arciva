import { useCallback, useSyncExternalStore } from 'react'

let slots: HTMLElement[] = []
const listeners = new Set<() => void>()

const change = (next: HTMLElement[]) => {
  slots = next
  listeners.forEach((listener) => listener())
}

/** The place in the header of a page where the progress of an import is shown. */
export function ProgressSlot() {
  const ref = useCallback((element: HTMLSpanElement | null) => {
    if (!element) return
    change([...slots, element])
    return () => change(slots.filter((slot) => slot !== element))
  }, [])
  // Without an import it is empty and takes no room, not even a gap.
  return <span ref={ref} className="contents" />
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Null on pages without a header. */
export const useProgressSlot = () => useSyncExternalStore(subscribe, () => slots.at(-1) ?? null)
