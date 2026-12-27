import { useLayoutEffect, useState } from 'react'

type Options = {
  /** Number of rows, or of columns in a horizontal list. */
  count: number
  /** Distance from the start of one row to the start of the next. */
  stride: number
  /** Space before the first row. */
  offset?: number
  horizontal?: boolean
}

/**
 * Which rows of a long list have to exist: those on the screen, and two screens more, so
 * that their photos are there before they are seen. Most of them are where the list moves.
 */
export function useVisibleRange(
  scroller: HTMLElement | null,
  { count, stride, offset = 0, horizontal = false }: Options
) {
  const [range, setRange] = useState({ start: 0, end: 12 })

  useLayoutEffect(() => {
    if (!scroller || stride <= 0) return
    let forwards = true
    // As far as the list has come in this direction.
    let farthest = 0
    const update = () => {
      const position = (horizontal ? scroller.scrollLeft : scroller.scrollTop) - offset
      const size =
        (horizontal ? scroller.clientWidth : scroller.clientHeight) ||
        (horizontal ? window.innerWidth : window.innerHeight)
      const spare = Math.ceil(size / stride)
      // Steps of several rows, because every change renders the list.
      const step = Math.max(1, Math.floor(spare / 3))
      const first = Math.floor(position / stride / step) * step
      // A small step back is no new direction.
      if ((farthest - position) * (forwards ? 1 : -1) > step * stride) forwards = !forwards
      farthest = forwards ? Math.max(farthest, position) : Math.min(farthest, position)
      const behind = Math.max(1, Math.floor(spare / 3))
      const ahead = 2 * spare - behind
      const start = Math.max(0, first - (forwards ? behind : ahead))
      const end = first + step + spare + 1 + (forwards ? ahead : behind)
      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [scroller, count, stride, offset, horizontal])

  const end = Math.min(count, range.end)
  return { start: Math.min(range.start, end), end }
}
