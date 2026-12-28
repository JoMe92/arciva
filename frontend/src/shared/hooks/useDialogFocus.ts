import { useEffect, useState, type RefObject } from 'react'

const inChat = () => document.activeElement?.closest('.agent-panel')
/** The dialog came with an answer, while the user was already writing the next request. */
const isWriting = () => {
  const field = document.activeElement
  return Boolean(inChat() && field instanceof HTMLTextAreaElement && field.value.trim())
}

/**
 * The focus goes into a dialog when it opens, and back to where it was afterwards. Whoever writes
 * in the assistant beside it goes on, unless the dialog is a question that has to be answered.
 */
export function useDialogFocus(panelRef: RefObject<HTMLElement | null>, question = false) {
  // Read before a field of the dialog takes the focus on its own.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    const panel = panelRef.current
    if (!panel?.contains(document.activeElement) && (question || !isWriting())) panel?.focus()
    return () => {
      if (!inChat()) opener?.focus({ preventScroll: true })
    }
  }, [opener, panelRef, question])
  // A focused button that gets disabled while saving drops the focus, and with it Escape.
  useEffect(() => {
    if (document.activeElement === document.body) panelRef.current?.focus({ preventScroll: true })
  })
}
