/** Ask on each jump so changing the system preference also works in an open project. */
export function scrollBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

/** Scrolls as far as needed to show what somebody has just opened, or its beginning if it is tall. */
export function showOpened(element: HTMLElement | null, block: ScrollLogicalPosition = 'nearest') {
  // Before that, its content is not there yet.
  requestAnimationFrame(() => {
    element?.scrollIntoView?.({ block, behavior: scrollBehavior() })
  })
}
