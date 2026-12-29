import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react'
import { mayLoadAhead, onMobileData } from '../mobileData'
import { planImages } from '../imageQueue'

/** Moving more than this in one step is not looking at photos any more. */
const PASSING_SCREENS = 0.75
/** The same for a movement of many steps: each photo is on the screen for 0.2 seconds. */
const PASSING_SCREENS_PER_SECOND = 5
/** Drawing the edits of a photo costs far more than its image, and frames of the movement. */
const NO_EDITS_SCREENS_PER_SECOND = 2
/** Shorter times say little about the speed, because steps come unevenly. */
const MEASURED_MS = 60
const SETTLED_MS = 50

/** Whether a list moves too fast for something, and the tiles that wait for it. */
class Gate {
  now = false
  readonly waiting = new Set<() => void>()

  set(now: boolean) {
    if (now === this.now) return
    this.now = now
    if (!now) for (const begin of this.waiting) begin()
  }
}

/** Whether a list moves too fast to look at photos, or at least for their edits. */
class Passing extends Gate {
  scroller: HTMLElement | null = null
  direction = 1
  readonly mayLoadAhead = mayLoadAhead
  readonly edits = new Gate()

  watch(scroller: HTMLElement | null) {
    if (!scroller) return
    const stop = onMobileData(() => planImages())
    this.scroller = scroller
    let previous = scroller.scrollTop
    let distance = 0
    let since = performance.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const settle = () => {
      clearTimeout(timer)
      this.set(false)
      this.edits.set(false)
    }
    const handleScroll = () => {
      const height = scroller.clientHeight
      if (scroller.scrollTop !== previous) this.direction = Math.sign(scroller.scrollTop - previous)
      const step = Math.abs(scroller.scrollTop - previous)
      previous = scroller.scrollTop
      distance += step
      const now = performance.now()
      const time = now - since
      const jump = step > PASSING_SCREENS * height
      if (jump) {
        this.set(true)
        this.edits.set(true)
      }
      if (time >= MEASURED_MS) {
        const speed = ((distance / time) * 1000) / height
        // Slower again: load at once, before the list stands still.
        this.set(jump || speed > PASSING_SCREENS_PER_SECOND)
        this.edits.set(jump || speed > NO_EDITS_SCREENS_PER_SECOND)
        distance = 0
        since = now
      }
      clearTimeout(timer)
      if (this.edits.now) timer = setTimeout(settle, SETTLED_MS)
    }
    // Before the grid creates the tiles for this position.
    scroller.addEventListener('scroll', handleScroll, { passive: true, capture: true })
    return () => {
      scroller.removeEventListener('scroll', handleScroll, { capture: true })
      stop()
      this.scroller = null
      settle()
    }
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
  useLayoutEffect(() => passing.watch(scroller), [passing, scroller])
  return passing
}

function useGate(gate: Gate | undefined, known: boolean): boolean {
  const [begun, setBegun] = useState(known || !gate?.now)
  useEffect(() => {
    if (begun || !gate) return
    const begin = () => setBegun(true)
    // It can have ended since the tile was rendered.
    if (!gate.now) begin()
    gate.waiting.add(begin)
    return () => void gate.waiting.delete(begin)
  }, [begun, gate])
  return begun
}

/**
 * False for a tile that was created while its grid moves too fast. Loading hundreds of
 * photos on the way would delay those at the destination. What has begun goes on, so that
 * photos on the screen do not vanish.
 */
export const useMayLoad = (known = false): boolean =>
  useGate(useContext(PassingContext) ?? undefined, known)

/** The same for drawing the edits of a photo, which already has to wait at a lower speed. */
export const useMayDrawEdits = (): boolean => useGate(useContext(PassingContext)?.edits, false)
