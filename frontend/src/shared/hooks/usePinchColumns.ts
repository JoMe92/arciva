import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { anchorAt, type GridLayout, type GridPlace } from '../gridPlace'
import { MIN_COLUMNS, setThumbSize, thumbSizeFor } from '../thumbSize'

/** How far a pinch has to go beyond a number of columns before they change. */
const STEP = 0.6

type Options = GridLayout & {
  enabled: boolean
  /** Width of all columns with their gaps. */
  width: number
  gap: number
  place: RefObject<GridPlace>
}

const distance = ([a, b]: TouchList | Touch[]) =>
  Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)

/**
 * Two fingers change the number of columns, and the photo between them stays there. The
 * scroller needs `touch-action: pan-y`, or the browser magnifies the whole page.
 */
export function usePinchColumns(scroller: HTMLElement | null, options: Options) {
  const optionsRef = useRef(options)
  useLayoutEffect(() => {
    optionsRef.current = options
  })
  const { enabled } = options

  useEffect(() => {
    if (!scroller || !enabled) return
    let pinch: { distance: number; columns: number; anchor: GridPlace['anchor'] } | null = null
    const move = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return
      if (event.cancelable) event.preventDefault()
      const { columns, width, gap, place } = optionsRef.current
      const wanted = (pinch.columns * pinch.distance) / Math.max(1, distance(event.touches))
      if (Math.abs(wanted - columns) < STEP) return
      const next = Math.max(MIN_COLUMNS, Math.round(wanted))
      if (next === columns) return
      place.current.anchor = pinch.anchor
      setThumbSize(thumbSizeFor(next, width, gap))
    }
    // The photos below the fingers can leave the list. Their events then no longer reach it.
    let targets: EventTarget[] = []
    const end = () => {
      pinch = null
      for (const target of targets) {
        target.removeEventListener('touchmove', move as EventListener)
        target.removeEventListener('touchend', end)
        target.removeEventListener('touchcancel', end)
      }
      targets = []
    }
    const start = (event: TouchEvent) => {
      end()
      if (event.touches.length !== 2) return
      const { columns, width, gap } = optionsRef.current
      const [a, b] = event.touches
      const box = scroller.getBoundingClientRect()
      const x = (a.clientX + b.clientX) / 2 - box.left
      const y = (a.clientY + b.clientY) / 2 - box.top
      const column = Math.floor((x / (width + gap)) * columns)
      pinch = {
        distance: Math.max(1, distance(event.touches)),
        columns,
        anchor: anchorAt(
          optionsRef.current,
          scroller.scrollTop,
          y,
          Math.min(columns - 1, Math.max(0, column))
        ),
      }
      // Only now, because a listener that can stop scrolling makes it slower.
      targets = [...new Set([a.target, b.target])]
      for (const target of targets) {
        target.addEventListener('touchmove', move as EventListener, { passive: false })
        target.addEventListener('touchend', end)
        target.addEventListener('touchcancel', end)
      }
    }
    scroller.addEventListener('touchstart', start, { passive: true })
    return () => {
      end()
      scroller.removeEventListener('touchstart', start)
    }
  }, [enabled, scroller])
}
