import { useCallback, useLayoutEffect, useRef } from 'react'

type Grid = { count: number; columns: number }

/** The place of the photo that an element belongs to, or -1. */
export const cellIndex = (target: EventTarget) => {
  const cell = target instanceof Element ? target.closest<HTMLElement>('[data-grid-index]') : null
  return cell ? Number(cell.dataset.gridIndex) : -1
}

/** Where a key leads to, or null if it does not move. */
export function nextIndex(key: string, from: number, { count, columns }: Grid): number | null {
  const last = count - 1
  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, from - 1)
    case 'ArrowRight':
      return Math.min(last, from + 1)
    case 'ArrowUp':
      return from >= columns ? from - columns : from
    case 'ArrowDown': {
      // The last row may be shorter, and the way down still leads into it.
      const lastRow = Math.floor(last / columns)
      return Math.floor(from / columns) < lastRow ? Math.min(last, from + columns) : from
    }
    case 'Home':
      return 0
    case 'End':
      return last
    default:
      return null
  }
}

const scrollTo = (scroller: HTMLElement, top: number) => {
  scroller.scrollTop = top
}

/**
 * The focus in a long grid. The Tab key stops at one photo only, and not at each of thousands,
 * and the returned function moves the focus to another one, also if it is not on the page yet.
 */
export function useGridFocus(
  scroller: HTMLElement | null,
  { count, columns, stride }: Grid & { stride: number }
) {
  const currentRef = useRef(0)
  const wantedRef = useRef<number | null>(null)

  const update = useCallback(() => {
    if (!scroller) return
    const cells = [...scroller.querySelectorAll<HTMLElement>('[data-grid-index]')]
    const stop = cells.find((cell) => cellIndex(cell) === currentRef.current) ?? cells[0]
    for (const cell of cells) {
      const button = cell.querySelector('button')
      if (button) button.tabIndex = cell === stop ? 0 : -1
    }
    if (wantedRef.current === null || !stop || cellIndex(stop) !== wantedRef.current) return
    wantedRef.current = null
    stop.querySelector('button')?.focus({ preventScroll: true })
  }, [scroller])

  // Photos come and go while the grid is scrolled.
  useLayoutEffect(update)

  useLayoutEffect(() => {
    if (!scroller) return
    const remember = (event: FocusEvent) => {
      const index = cellIndex(event.target!)
      if (index < 0 || index === currentRef.current) return
      currentRef.current = index
      update()
    }
    scroller.addEventListener('focusin', remember)
    return () => scroller.removeEventListener('focusin', remember)
  }, [scroller, update])

  return useCallback(
    (index: number) => {
      if (!scroller || index < 0 || index >= count) return
      currentRef.current = index
      wantedRef.current = index
      const top = Math.floor(index / columns) * stride
      if (top < scroller.scrollTop) scrollTo(scroller, top)
      else if (top + stride > scroller.scrollTop + scroller.clientHeight)
        scrollTo(scroller, top + stride - scroller.clientHeight)
      update()
    },
    [columns, count, scroller, stride, update]
  )
}
