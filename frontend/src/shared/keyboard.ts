import type { MouseEvent } from 'react'

/** On a Mac, Cmd takes the place of Ctrl, and the key above Enter deletes. */
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)

/** Letters belong to a field while the user writes in it. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches(
      'textarea, select, input:not([type="range"], [type="checkbox"], [type="radio"])'
    ))

/** Sliders, dividers and groups keep their navigation keys even when already at a limit. */
export const movesControl = ({ key, target }: KeyboardEvent) =>
  target instanceof HTMLElement &&
  ((/^(Arrow|Page|Home$|End$)/.test(key) &&
    target.matches('input[type="range"], [role="separator"]')) ||
    (/^(Arrow| $)/.test(key) && target.matches('input[type="radio"]')))

/**
 * For the label of a choice, as `onClick`: after a mouse or a finger, the keys belong to the page
 * again, as after a slider. Whoever comes with the Tab key keeps the arrows. A dialog keeps the
 * focus inside.
 */
export function leaveChoice({ detail, currentTarget }: MouseEvent<HTMLElement>) {
  if (!detail || currentTarget.closest('[role="dialog"]')) return
  const input = currentTarget.querySelector('input')
  // The browser gives it the focus after this event.
  requestAnimationFrame(() => input?.blur())
}

/** A menu always covers the photos. A dialog can itself contain the photos being chosen. */
export const coversPhotos = (inDialog = false) =>
  Boolean(document.querySelector(inDialog ? '[role="menu"]' : '[role="dialog"], [role="menu"]'))

export const isDeleteKey = (key: string) => key === 'Delete' || (key === 'Backspace' && isMac())

/** How a shortcut is written for this computer. */
export const keyLabel = (keys: string) => (isMac() ? keys.replace(/\b(Ctrl|Strg)\b/g, 'Cmd') : keys)

/** The same shortcut for `aria-keyshortcuts`, which has names of its own in every language. */
export const ariaKeys = (keys: string) =>
  keys
    .replace(/ /g, '')
    .replace(/\b(Ctrl|Strg)\b/g, isMac() ? 'Meta' : 'Control')
    .replace(/\bUmschalt\b/g, 'Shift')
