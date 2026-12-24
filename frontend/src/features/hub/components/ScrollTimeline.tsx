import React, { useEffect, useState } from 'react'
import TimelineHandle from './TimelineHandle'

/** Shorter lists are easy to scroll without a handle. */
const MIN_SCREENS = 3

/** The handle with the date for a scrolling element. It alone follows every step. */
export default function ScrollTimeline({
  scroller,
  labelAt,
}: {
  scroller: HTMLElement
  labelAt: (scrollTop: number) => string
}) {
  const [metrics, setMetrics] = useState({ top: 0, height: 0, view: 0 })
  useEffect(() => {
    const update = () =>
      setMetrics({
        top: scroller.scrollTop,
        height: scroller.scrollHeight,
        view: scroller.clientHeight,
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
  return (
    <TimelineHandle
      scrollTop={metrics.top}
      scrollHeight={metrics.height}
      clientHeight={metrics.view}
      label={labelAt(metrics.top)}
      onScrollTo={(top) => scroller.scrollTo({ top })}
    />
  )
}
