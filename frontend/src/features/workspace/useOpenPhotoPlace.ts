import { useLayoutEffect, useRef, type RefObject } from 'react'
import { isWaiting } from './photoChanges'
import type { Photo } from './types'

/**
 * When the list changes, the open photo stays open, wherever it is now. Without it, the
 * photo at its place follows. Before the screen shows another photo in between.
 */
export function useOpenPhotoPlace(
  visible: Photo[],
  positions: ReadonlyMap<string, number>,
  current: number,
  setCurrent: (index: number) => void,
  openIdRef: RefObject<string | null>
) {
  const locatedInRef = useRef(visible)
  useLayoutEffect(() => {
    if (!visible.length) return
    if (locatedInRef.current !== visible) {
      locatedInRef.current = visible
      const openId = openIdRef.current
      let idx = openId ? (positions.get(openId) ?? -1) : -1
      // The RAW file took the place of its JPEG.
      if (idx < 0 && openId)
        idx = visible.findIndex((photo) => photo.isStacked && photo.pairedAssetId === openId)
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
    // Before the first picture of an import, nobody has chosen this photo.
    openIdRef.current = current === 0 && isWaiting(visible[0]) ? null : visible[current].id
  }, [visible, positions, current, setCurrent, openIdRef])
}
