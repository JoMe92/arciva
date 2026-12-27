import { useCallback } from 'react'

/**
 * For a bar that scrolls sideways without a scrollbar: marks the sides where it goes on, and
 * `.scrolls-on` fades them out.
 */
export function useScrollEdges<T extends HTMLElement>() {
  return useCallback((bar: T | null) => {
    if (!bar) return
    const mark = () => {
      const end = bar.scrollWidth - bar.clientWidth
      // Rounding leaves up to one pixel.
      bar.toggleAttribute('data-more-before', bar.scrollLeft > 1)
      bar.toggleAttribute('data-more-after', bar.scrollLeft < end - 1)
    }
    mark()
    bar.addEventListener('scroll', mark, { passive: true })
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark)
    sizes?.observe(bar)
    // Its content changes with the photo and with the part.
    const content = new MutationObserver(mark)
    content.observe(bar, { childList: true })
    return () => {
      bar.removeEventListener('scroll', mark)
      sizes?.disconnect()
      content.disconnect()
    }
  }, [])
}
