import type { KeyboardEvent } from 'react'

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'

/** Keeps Tab inside a dialog. Between its elements, the browser moves the focus. */
export function trapTab(event: KeyboardEvent, dialog: HTMLElement | null) {
  if (event.key !== 'Tab' || !dialog) return
  const targets = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    // Some buttons are only shown on certain screens.
    (target) => target.checkVisibility?.() ?? true
  )
  const active = document.activeElement
  const first = targets[0]
  const last = targets[targets.length - 1]
  const leaving = event.shiftKey ? active === first || active === dialog : active === last
  if (first && !leaving) return
  event.preventDefault()
  ;(event.shiftKey ? last : first)?.focus()
}
