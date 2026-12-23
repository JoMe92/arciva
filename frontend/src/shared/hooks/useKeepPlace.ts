import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { topAnchor, scrollTopFor, type GridLayout, type GridPlace } from '../gridPlace'

type Options = GridLayout & {
  place: RefObject<GridPlace>
  /** Another list starts at the top. */
  listKey: string
  /** The photo that covers the grid at the moment, or -1. */
  open?: number
  /** False while the layout is not known yet. */
  ready: boolean
  /** Called before the screen shows the new place. */
  onMove?: (scrollTop: number) => void
}

const scrollTo = (scroller: HTMLElement, top: number) => {
  scroller.scrollTop = top
}

/**
 * Keeps the same photos on the screen when columns or rows of a grid change. The scroller
 * needs `overflow-anchor: none`, or the browser corrects the position as well.
 */
export function useKeepPlace(
  scroller: HTMLElement | null,
  { columns, stride, offset, place, listKey, open = -1, ready, onMove }: Options
) {
  const layoutRef = useRef<GridLayout | null>(null)
  /** Where the last own movement ended, until the user scrolls. */
  const settledRef = useRef<{ top: number; short: boolean } | null>(null)

  useLayoutEffect(() => {
    if (!scroller || !ready || stride <= 0) return
    const state = place.current
    if (state.key !== listKey) Object.assign(state, { key: listKey, anchor: null })
    const before = layoutRef.current
    const layout = { columns, stride, offset }
    layoutRef.current = layout
    if (open >= 0) Object.assign(state, { opened: open })
    const opened = open >= 0 ? null : state.opened
    const moved =
      before?.columns !== columns || before.stride !== stride || before.offset !== offset
    // The list may still be loading, and the place further down than its end.
    if (!moved && !settledRef.current?.short && opened === null) return

    let { anchor } = state
    if (opened !== null) {
      const top = anchor ? scrollTopFor(layout, anchor) : 0
      const rowTop = offset + Math.floor(opened / columns) * stride
      if (rowTop < top || rowTop + stride > top + scroller.clientHeight)
        anchor = { index: opened, rows: 0.5, at: scroller.clientHeight / 2 }
      Object.assign(state, { anchor, opened: null })
    }
    if (!anchor) return
    const wanted = scrollTopFor(layout, anchor)
    if (Math.abs(scroller.scrollTop - wanted) >= 1) scrollTo(scroller, wanted)
    const top = scroller.scrollTop
    settledRef.current = { top, short: wanted - top > 1 }
    onMove?.(top)
  })

  useEffect(() => {
    if (!scroller) return
    const update = () => {
      const top = scroller.scrollTop
      if (!layoutRef.current) return
      if (settledRef.current && Math.abs(top - settledRef.current.top) < 1) return
      settledRef.current = null
      place.current.anchor = top > 0 ? topAnchor(layoutRef.current, top) : null
    }
    scroller.addEventListener('scroll', update, { passive: true })
    return () => scroller.removeEventListener('scroll', update)
  }, [place, scroller])
}
