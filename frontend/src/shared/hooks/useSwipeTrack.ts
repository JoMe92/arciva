import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

type Point = { x: number; y: number }

/** Movement after which it is clear that this is no tap. */
const START_DISTANCE = 8
/** Part of the width after which the next photo comes, however slow the finger is. */
const FAR = 0.3
/** Pixels per millisecond after which it comes, however short the way was. */
const FAST = 0.15
/** What counts as the speed is the end of the movement. */
const SPEED_MS = 100
const SETTLE_MS = 180
/** Longest wait for the other photo, before the old one is shown again. */
const GIVE_UP_MS = 600
/** Space between two photos. */
export const SWIPE_GAP = 16

const settleTime = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : SETTLE_MS

/**
 * Moves an element with the finger to the next or previous photo. The element is moved
 * without rendering, so that it keeps up with the finger.
 */
export function useSwipeTrack({
  trackRef,
  photoId,
  hasPrevious,
  hasNext,
  onStep,
}: {
  /** The element that moves. */
  trackRef: RefObject<HTMLDivElement | null>
  /** The photo in the middle. */
  photoId: string | undefined
  hasPrevious: boolean
  hasNext: boolean
  onStep: (delta: 1 | -1) => void
}) {
  /** The neighbours are needed. */
  const [swiping, setSwiping] = useState(false)
  const finger = useRef<{ start: Point; path: { x: number; time: number }[]; far: boolean } | null>(
    null
  )
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** The step that is taken when the photo has slid into place. */
  const pending = useRef<1 | -1 | null>(null)
  /** A step has been taken, but the other photo is not there yet. */
  const waiting = useRef(false)
  const latestOnStep = useRef(onStep)
  useLayoutEffect(() => {
    latestOnStep.current = onStep
  })

  const place = useCallback(
    (x: number, time: number) => {
      if (!trackRef.current) return
      Object.assign(trackRef.current.style, {
        transition: time ? `transform ${time}ms ease-out` : 'none',
        transform: x ? `translate3d(${x}px, 0, 0)` : '',
      })
    },
    [trackRef]
  )

  /** Back to the middle, for the photo that is there now. */
  const rest = useCallback(() => {
    clearTimeout(timer.current)
    waiting.current = false
    place(0, 0)
    setSwiping(false)
  }, [place])

  const takeStep = useCallback(() => {
    const delta = pending.current
    if (!delta || waiting.current) return
    pending.current = null
    waiting.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(rest, GIVE_UP_MS)
    latestOnStep.current(delta)
  }, [rest])

  // Before the screen shows the other photo.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the way is over
    rest()
    // From a swipe that was faster than this photo.
    takeStep()
  }, [photoId, rest, takeStep])
  useEffect(() => () => clearTimeout(timer.current), [])

  const width = () => (trackRef.current?.clientWidth ?? 0) + SWIPE_GAP

  const start = (point: Point, time: number) => {
    // A second swipe does not wait for the first one.
    takeStep()
    finger.current = { start: point, path: [{ x: point.x, time }], far: false }
  }

  const move = (point: Point, time: number) => {
    const current = finger.current
    if (!current) return
    const dx = point.x - current.start.x
    const dy = point.y - current.start.y
    if (!current.far) {
      if (Math.hypot(dx, dy) < START_DISTANCE) return
      if (Math.abs(dx) < Math.abs(dy)) {
        finger.current = null
        return
      }
      current.far = true
      clearTimeout(timer.current)
    }
    setSwiping(true)
    current.path = [...current.path.filter((p) => time - p.time <= SPEED_MS), { x: point.x, time }]
    const open = dx > 0 ? hasPrevious : hasNext
    place(open ? dx : dx / 4, 0)
  }

  /** Lifts the finger. Returns whether it was a swipe, and not a tap. */
  const end = (point: Point, time: number) => {
    const current = finger.current
    if (!current?.far) {
      finger.current = null
      return false
    }
    move(point, time)
    finger.current = null
    const dx = point.x - current.start.x
    const first = current.path[0]
    const speed = time > first.time ? (point.x - first.x) / (time - first.time) : 0
    const fast = Math.abs(speed) >= FAST && speed * dx > 0
    const slowBack = Math.abs(speed) >= FAST && speed * dx < 0
    const delta = dx > 0 ? -1 : 1
    const duration = settleTime()
    if (
      (delta < 0 ? hasPrevious : hasNext) &&
      (fast || (!slowBack && Math.abs(dx) >= FAR * width()))
    ) {
      place(-delta * width(), duration)
      pending.current = delta
      timer.current = setTimeout(takeStep, duration)
    } else {
      place(0, duration)
      timer.current = setTimeout(rest, duration)
    }
    return true
  }

  /** The fingers do something else. */
  const cancel = () => {
    const current = finger.current
    finger.current = null
    if (current?.far) {
      const duration = settleTime()
      place(0, duration)
      timer.current = setTimeout(rest, duration)
    }
  }

  return { swiping, start, move, end, cancel }
}
