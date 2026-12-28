/**
 * Gives an element the keyboard if nobody has it, such as after the button that was pressed has
 * gone or cannot be seen any more. Whoever works with another control keeps it.
 */
export function focusIfLost(element: HTMLElement | null) {
  const { activeElement } = document
  if (
    !activeElement ||
    activeElement === document.body ||
    getComputedStyle(activeElement).visibility === 'hidden'
  )
    element?.focus({ preventScroll: true })
}
