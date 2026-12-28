import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * Keeps an area as high as it was while its next content is on its way, so that nothing below
 * it moves up and down again. Returns the `ref` for the area.
 */
export function useHeldHeight<T extends HTMLElement>(waiting: boolean) {
  const area = useRef<T | null>(null)
  const observer = useRef<ResizeObserver | null>(null)
  const held = useRef(0)
  const isWaiting = useRef(waiting)

  useLayoutEffect(() => {
    isWaiting.current = waiting
    if (!area.current) return
    area.current.style.minHeight = waiting && held.current ? `${held.current}px` : ''
    if (!waiting) held.current = area.current.offsetHeight
  }, [waiting])

  return useCallback((element: T | null) => {
    observer.current?.disconnect()
    area.current = element
    if (!element) return
    // Also what comes later or is opened, such as a long description.
    observer.current = new ResizeObserver(() => {
      if (!isWaiting.current) held.current = element.offsetHeight
    })
    observer.current.observe(element)
  }, [])
}
