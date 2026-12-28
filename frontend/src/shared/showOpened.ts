/** Scrolls as far as needed to show what somebody has just opened, or its beginning if it is tall. */
export function showOpened(
  element: HTMLElement | null,
  block: ScrollLogicalPosition = 'nearest'
) {
  // Before that, its content is not there yet.
  requestAnimationFrame(() => {
    const isStill = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    element?.scrollIntoView?.({ block, behavior: isStill ? 'auto' : 'smooth' })
  })
}
