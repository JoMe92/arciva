import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * A function that stays the same and does what the newest `act` does. For the many entries of a
 * list with `memo`, which would otherwise all draw again because their functions are new. Only
 * for events: while drawing, it would still do what the last `act` did.
 */
export function useSteady<Args extends unknown[]>(act: (...args: Args) => void) {
  const newest = useRef(act)
  useLayoutEffect(() => {
    newest.current = act
  })
  return useCallback((...args: Args) => newest.current(...args), [])
}
