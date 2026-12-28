/**
 * For a radio group of buttons with pictures. As with fields of the browser, the arrow keys
 * choose the one before or after, and Tab reaches the group only once.
 */
export function chooseWithArrows(event: React.KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!step || event.altKey || event.ctrlKey || event.metaKey) return
  const choices = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)'),
  ]
  const at = choices.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  // Otherwise they would open the next photo.
  event.preventDefault()
  event.stopPropagation()
  const next = choices[(at + step + choices.length) % choices.length]
  next.focus()
  next.click()
}

/** The `tabIndex` of each choice: Tab stops at the chosen one, or at the first without one. */
export const tabStops = <T>(choices: T[], chosen: (choice: T) => boolean): (0 | -1)[] => {
  const stop = Math.max(0, choices.findIndex(chosen))
  return choices.map((_, index) => (index === stop ? 0 : -1))
}
