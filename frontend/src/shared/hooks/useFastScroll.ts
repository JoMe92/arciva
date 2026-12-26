import { createContext, useContext, useEffect, useState } from 'react'

/** Moving more than this in one step is not looking at photos any more. */
const PASSING_SCREENS = 0.75
/** The same for a movement of many steps: each photo is on the screen for 0.2 seconds. */
const PASSING_SCREENS_PER_SECOND = 5
/** Shorter times say little about the speed, because steps come unevenly. */
const MEASURED_MS = 60
const SETTLED_MS = 120

/** Whether a list moves too fast to look at photos. */
class Passing {
  now = false
  readonly waiting = new Set<() => void>()

  set(now: boolean) {
    this.now = now
    if (!now) for (const begin of this.waiting) begin()
  }
}

/** Of the grid around a tile. */
export const PassingContext = createContext<Passing | null>(null)

/**
 * Watches how fast a list is scrolled, for the tiles in its `PassingContext`. This is no
 * state, because a change would render every tile of the grid, in the middle of scrolling.
 */
export function useFastScroll(scroller: HTMLElement | null): Passing {
  const [passing] = useState(() => new Passing())
  useEffect(() => {
    if (!scroller) return
    let previous = scroller.scrollTop
    let distance = 0
    let since = performance.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const settle = () => {
      clearTimeout(timer)
      timer = undefined
      if (passing.now) passing.set(false)
    }
    const handleScroll = () => {
      const height = scroller.clientHeight
      const step = Math.abs(scroller.scrollTop - previous)
      previous = scroller.scrollTop
      distance += step
      const now = performance.now()
      const time = now - since
      let fast = step > PASSING_SCREENS * height
      if (time >= MEASURED_MS) {
        fast ||= (distance / time) * 1000 > PASSING_SCREENS_PER_SECOND * height
        // Slower again: load at once, before the list stands still.
        if (!fast) settle()
        distance = 0
        since = now
      }
      if (!fast && !passing.now) return
      clearTimeout(timer)
      timer = setTimeout(settle, SETTLED_MS)
      passing.set(true)
    }
    // Before the grid creates the tiles for this position.
    scroller.addEventListener('scroll', handleScroll, { passive: true, capture: true })
    return () => {
      scroller.removeEventListener('scroll', handleScroll, { capture: true })
      settle()
    }
  }, [passing, scroller])
  return passing
}

/**
 * False for a tile that was created while its grid moves too fast. Loading hundreds of
 * photos on the way would delay those at the destination. What has begun goes on, so that
 * photos on the screen do not vanish.
 */
export function useMayLoad(known = false): boolean {
  const passing = useContext(PassingContext)
  const [begun, setBegun] = useState(known || !passing?.now)
  useEffect(() => {
    if (begun || !passing) return
    const begin = () => setBegun(true)
    // It can have ended since the tile was rendered.
    if (!passing.now) begin()
    passing.waiting.add(begin)
    return () => void passing.waiting.delete(begin)
  }, [begun, passing])
  return begun
}
