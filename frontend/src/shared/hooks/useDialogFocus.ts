import { useEffect, useState, type RefObject } from 'react'

/** The focus goes into a dialog when it opens, and back to where it was afterwards. */
export function useDialogFocus(panelRef: RefObject<HTMLElement | null>) {
  // Read before a field of the dialog takes the focus on its own.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus()
    return () => opener?.focus({ preventScroll: true })
  }, [opener, panelRef])
  // A focused button that gets disabled while saving drops the focus, and with it Escape.
  useEffect(() => {
    if (document.activeElement === document.body) panelRef.current?.focus({ preventScroll: true })
  })
}
