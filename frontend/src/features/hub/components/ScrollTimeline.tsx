import React, { useEffect, useState } from 'react'
import type { DateName } from '../../../shared/dateScale'
import TimelineHandle from './TimelineHandle'

/** Shorter lists are easy to scroll without a handle. */
const MIN_SCREENS = 3

/**
 * The handle with the date for a scrolling element. It alone follows every step. The
 * element around it must end where the scrolling one ends, at the right.
 */
export default function ScrollTimeline({
  scroller,
  labelAt,
}: {
  scroller: HTMLElement
  labelAt: (scrollTop: number) => DateName | null
}) {
  const [metrics, setMetrics] = useState({ top: 0, height: 0, view: 0, bar: 0 })
  useEffect(() => {
    const update = () =>
      setMetrics({
        top: scroller.scrollTop,
        height: scroller.scrollHeight,
        view: scroller.clientHeight,
        // Nothing where the scrollbar lies over the content, as on a phone.
        bar: scroller.offsetWidth - scroller.clientWidth,
      })
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(scroller)
    if (scroller.firstElementChild) observer?.observe(scroller.firstElementChild)
    return () => {
      scroller.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [scroller])

  if (metrics.height <= MIN_SCREENS * metrics.view) return null
  const name = labelAt(metrics.top)
  if (!name) return null
  return (
    <TimelineHandle
      scrollTop={metrics.top}
      scrollHeight={metrics.height}
      clientHeight={metrics.view}
      label={name.label}
      valueText={name.full}
      edge={metrics.bar}
      onScrollTo={(top) => scroller.scrollTo({ top })}
    />
  )
}
