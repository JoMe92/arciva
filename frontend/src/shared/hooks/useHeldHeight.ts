import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * Keeps an area as high as it was while its next content is on its way, so that nothing below
 * it moves up and down again. Returns the `ref` for the area.
 *
 * With `keepLargest`, it stays as high as its highest content so far, for rows of which some
 * need a second line. A new width begins again.
 */
export function useHeldHeight<T extends HTMLElement>(waiting: boolean, keepLargest = false) {
  const area = useRef<T | null>(null)
  const observer = useRef<ResizeObserver | null>(null)
  const held = useRef(0)
  const width = useRef(0)
  const isWaiting = useRef(waiting)

  const measure = useCallback(() => {
    const element = area.current
    if (!element) return
    if (keepLargest && element.offsetWidth !== width.current) {
      width.current = element.offsetWidth
      held.current = 0
      element.style.minHeight = ''
    }
    if (!isWaiting.current) held.current = element.offsetHeight
    if (keepLargest) element.style.minHeight = held.current ? `${held.current}px` : ''
  }, [keepLargest])

  useLayoutEffect(() => {
    isWaiting.current = waiting
    if (!area.current) return
    if (!keepLargest) {
      area.current.style.minHeight = waiting && held.current ? `${held.current}px` : ''
    }
    measure()
  }, [waiting, keepLargest, measure])

  return useCallback(
    (element: T | null) => {
      observer.current?.disconnect()
      area.current = element
      if (!element) return
      // Also what comes later or is opened, such as a long description.
      observer.current = new ResizeObserver(measure)
      observer.current.observe(element)
    },
    [measure]
  )
}
