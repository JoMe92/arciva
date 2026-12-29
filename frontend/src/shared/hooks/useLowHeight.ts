import { useCallback, useState } from 'react'

/**
 * Whether an element is lower than so many rem. With large text that comes early, as a rem grows
 * with it. Returns the ref for the element, too.
 */
export function useLowHeight<T extends HTMLElement>(rem: number) {
  const [low, setLow] = useState(false)
  const ref = useCallback(
    (element: T | null) => {
      if (!element || typeof ResizeObserver === 'undefined') return
      const measure = () => {
        const size = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        // While it is hidden, it has no height.
        if (element.clientHeight) setLow(element.clientHeight < rem * size)
      }
      measure()
      const sizes = new ResizeObserver(measure)
      sizes.observe(element)
      // The size of the text changes what is in it, but not the element itself.
      for (const child of element.children) sizes.observe(child)
      return () => sizes.disconnect()
    },
    [rem]
  )
  return [ref, low] as const
}
