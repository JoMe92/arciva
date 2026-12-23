import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

/** Longest time between the two taps of a double tap. */
export const DOUBLE_TAP_MS = 300

/** Tells a single tap from the first half of a double tap, for which it has to wait. */
export function useSingleTap(onTap?: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(onTap)
  useLayoutEffect(() => {
    latest.current = onTap
  })
  /** Another finger is on the screen. */
  const cancel = useCallback(() => clearTimeout(timer.current), [])
  useEffect(() => cancel, [cancel])
  const tapped = useCallback(() => {
    cancel()
    timer.current = setTimeout(() => latest.current?.(), DOUBLE_TAP_MS)
  }, [cancel])
  return { tapped, cancel }
}
