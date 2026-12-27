import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

type Point = { x: number; y: number }
export type Away = 'up' | 'down'

/** The same as for a swipe to the side, see `useSwipeTrack`. */
const START_DISTANCE = 8
const SETTLE_MS = 180
const SPEED_MS = 100
/** Longest wait for the other photo, before this one is shown again. */
const GIVE_UP_MS = 600
/** Part of the height after which the photo goes. More than to the side, as this decides. */
const FAR = 0.2
/** Pixels per millisecond after which it goes, if the way was not very short. */
const FAST = 0.4
const SHORT = 40

const settleTime = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : SETTLE_MS

/**
 * Moves a photo up or down with the finger, out of the picture. It works together with
 * `useSwipeTrack`: the first movement says which of them the finger means.
 */
export function useSwipeAway({
  trackRef,
  photoId,
  onAway,
  onLean,
}: {
  /** The element that moves. */
  trackRef: RefObject<HTMLDivElement | null>
  photoId: string
  /** The photo has left. */
  onAway?: (direction: Away) => void
  /** Where it would go if the finger was lifted now. */
  onLean?: (direction: Away | null) => void
}) {
  const finger = useRef<{ start: Point; path: { y: number; time: number }[]; far: boolean } | null>(
    null
  )
  const lean = useRef<Away | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef({ onAway, onLean })
  useLayoutEffect(() => {
    latest.current = { onAway, onLean }
  })

  const place = useCallback(
    (y: number, time: number) => {
      if (!trackRef.current) return
      Object.assign(trackRef.current.style, {
        transition: time ? `transform ${time}ms ease-out` : 'none',
        transform: y ? `translate3d(0, ${y}px, 0)` : '',
      })
    },
    [trackRef]
  )
  const tell = useCallback((direction: Away | null) => {
    if (lean.current === direction) return
    lean.current = direction
    latest.current.onLean?.(direction)
  }, [])

  // Before the screen shows the other photo.
  useLayoutEffect(() => {
    clearTimeout(timer.current)
    finger.current = null
    place(0, 0)
    tell(null)
  }, [photoId, place, tell])
  useEffect(() => () => clearTimeout(timer.current), [])

  const height = () => trackRef.current?.clientHeight || 1

  const directionAt = (point: Point, time: number): Away | null => {
    const current = finger.current
    if (!current) return null
    const dy = point.y - current.start.y
    const first = current.path[0]
    const speed = time > first.time ? (point.y - first.y) / (time - first.time) : 0
    const fast = Math.abs(speed) >= FAST
    // Whoever moves back has thought again.
    if (fast && speed * dy < 0) return null
    if (Math.abs(dy) < FAR * height() && !(fast && Math.abs(dy) >= SHORT)) return null
    return dy < 0 ? 'up' : 'down'
  }

  const start = (point: Point, time: number) => {
    if (!latest.current.onAway) return
    finger.current = { start: point, path: [{ y: point.y, time }], far: false }
  }

  const move = (point: Point, time: number) => {
    const current = finger.current
    if (!current) return
    const dx = point.x - current.start.x
    const dy = point.y - current.start.y
    if (!current.far) {
      if (Math.hypot(dx, dy) < START_DISTANCE) return
      if (Math.abs(dy) <= Math.abs(dx)) {
        finger.current = null
        return
      }
      current.far = true
    }
    current.path = [...current.path.filter((p) => time - p.time <= SPEED_MS), { y: point.y, time }]
    place(dy, 0)
    tell(directionAt(point, time))
  }

  const back = () => {
    finger.current = null
    tell(null)
    place(0, settleTime())
  }

  /** Lifts the finger. Returns whether it was a swipe, and not a tap. */
  const end = (point: Point, time: number) => {
    if (!finger.current?.far) {
      finger.current = null
      return false
    }
    move(point, time)
    const direction = directionAt(point, time)
    if (!direction) {
      back()
      return true
    }
    finger.current = null
    const duration = settleTime()
    place(direction === 'up' ? -height() : height(), duration)
    timer.current = setTimeout(() => {
      timer.current = setTimeout(back, GIVE_UP_MS)
      latest.current.onAway?.(direction)
    }, duration)
    return true
  }

  /** The fingers do something else. */
  const cancel = () => {
    if (finger.current?.far) back()
    finger.current = null
  }

  return { start, move, end, cancel }
}
