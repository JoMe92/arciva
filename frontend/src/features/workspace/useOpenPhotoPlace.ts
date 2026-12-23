import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * When the list changes, the open photo stays open, wherever it is now. Without it, the
 * photo at its place follows. Before the screen shows another photo in between.
 */
export function useOpenPhotoPlace(
  visible: { id: string }[],
  current: number,
  setCurrent: (index: number) => void,
  openIdRef: RefObject<string | null>
) {
  const locatedInRef = useRef(visible)
  useLayoutEffect(() => {
    if (!visible.length) return
    if (locatedInRef.current !== visible) {
      locatedInRef.current = visible
      const idx = visible.findIndex((photo) => photo.id === openIdRef.current)
      if (idx >= 0 && idx !== current) {
        setCurrent(idx)
        return
      }
    }
    // An empty list leaves any number behind, even a negative one.
    const possible = Math.max(0, Math.min(current, visible.length - 1))
    if (possible !== current) {
      setCurrent(possible)
      return
    }
    openIdRef.current = visible[current].id
  }, [visible, current, setCurrent, openIdRef])
}
