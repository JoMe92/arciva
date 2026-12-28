import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'

/** A value that changes often, such as the edits while a slider moves. */
export type Shared<T> = {
  get: () => T
  set: (next: T) => void
  /** Tells `listener` about every change. The function that it returns ends that. */
  listen: (listener: () => void) => () => void
}

/** Whoever holds it is not drawn again when it changes, only those that read it with `useShared`. */
export function createShared<T>(value: T): Shared<T> {
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return
      value = next
      // A listener may end while the others are told.
      for (const listener of [...listeners]) listener()
    },
    listen: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

/**
 * What `select` reads from a shared value. Draws again only when that changes, together with the
 * states that are set at the same time. `useSyncExternalStore` would be faster than those, and
 * a slider would jump back for a moment when it is released.
 */
export function useShared<T, Selected>(
  shared: Shared<T>,
  select: (value: T) => Selected
): Selected {
  const selected = select(shared.get())
  const [, draw] = useReducer((count: number) => count + 1, 0)
  const drawn = useRef({ select, selected })
  useLayoutEffect(() => {
    drawn.current = { select, selected }
  })
  useEffect(() => {
    const look = () => {
      if (!Object.is(drawn.current.select(shared.get()), drawn.current.selected)) draw()
    }
    // It may have changed between the drawing and now.
    look()
    return shared.listen(look)
  }, [shared])
  return selected
}
