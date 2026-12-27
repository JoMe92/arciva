import type { KeyboardEvent } from 'react'

const FOCUSABLE =
  ':is(a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"])'
const CHAT = '.agent-panel'
const BESIDE_CHAT = '[data-assistant="beside"] > [role="dialog"], .beside-assistant'

/** The dialog or the view that shares the screen with the assistant. */
export const besideChat = () =>
  [...document.querySelectorAll<HTMLElement>(BESIDE_CHAT)].at(-1) ?? null

/** What can be used as well while this one is open: a dialog and the assistant beside it. */
function neighbourOf(dialog: HTMLElement): HTMLElement | null {
  if (dialog.matches(CHAT)) return dialog.dataset.full ? null : besideChat()
  return dialog.matches(BESIDE_CHAT)
    ? document.querySelector<HTMLElement>(`${CHAT}:not([data-full])`)
    : null
}

const targetsIn = (dialog: HTMLElement) =>
  Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    // Some buttons are only shown on certain screens.
    (target) => target.checkVisibility?.() ?? true
  )

/**
 * Keeps Tab inside a dialog, or inside of it and the assistant beside it. Between its elements,
 * the browser moves the focus.
 */
export function trapTab(event: KeyboardEvent, dialog: HTMLElement | null) {
  if (event.key !== 'Tab' || !dialog) return
  const targets = targetsIn(dialog)
  const active = document.activeElement
  const first = targets[0]
  const last = targets[targets.length - 1]
  const leaving = event.shiftKey ? active === first || active === dialog : active === last
  if (first && !leaving) return
  event.preventDefault()
  const neighbour = neighbourOf(dialog)
  const next = (neighbour && targetsIn(neighbour)) || []
  const around = next.length ? next : targets
  ;(event.shiftKey ? around[around.length - 1] : around[0])?.focus()
}
