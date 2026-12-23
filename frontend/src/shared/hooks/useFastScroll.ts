import { useEffect, useState } from 'react'

/** Moving more than this in one step is not looking at photos any more. */
const PASSING_SCREENS = 0.75
const SETTLED_MS = 120

/**
 * True while a list moves too fast to look at photos. Loading hundreds of them on the
 * way would delay those at the destination.
 */
export function useFastScroll(scroller: HTMLElement | null) {
  const [passing, setPassing] = useState(false)
  useEffect(() => {
    if (!scroller) return
    let previous = scroller.scrollTop
    let timer: ReturnType<typeof setTimeout> | undefined
    const handleScroll = () => {
      const passed =
        Math.abs(scroller.scrollTop - previous) > PASSING_SCREENS * scroller.clientHeight
      previous = scroller.scrollTop
      if (!passed && !timer) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        setPassing(false)
      }, SETTLED_MS)
      setPassing(true)
    }
    scroller.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', handleScroll)
      clearTimeout(timer)
      setPassing(false)
    }
  }, [scroller])
  return passing
}
