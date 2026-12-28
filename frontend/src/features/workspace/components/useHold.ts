import { useState } from 'react'
import { photoIdNow } from '../photoIds'

/** Whether both are the same photo, also if one of the phone has got its ID from the server since. */
export const isSamePhoto = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && photoIdNow(a) === photoIdNow(b))

/** The finger or mouse button that holds a slider, and the photo it was put down for. */
function createHold() {
  let held: { pointerId: number; photoId: string | null } | null = null
  return {
    /** `onLost` runs if it lets go without the slider, which is gone with its photo. */
    start(pointerId: number, photoId: string | null, onLost: () => void) {
      const mine = { pointerId, photoId }
      held = mine
      // After the slider itself has heard of it.
      const end = (event: PointerEvent) => {
        if (event.pointerId !== pointerId) return
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
        if (held !== mine) return
        held = null
        onLost()
      }
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
    },
    /** Whether this pointer held it until now. */
    end(pointerId: number) {
      if (held?.pointerId !== pointerId) return false
      held = null
      return true
    },
    isActive: () => held !== null,
    /** Whether it was put down for another photo, so that its movements mean nothing for this one. */
    isOfOther: (photoId: string | null) => held !== null && !isSamePhoto(held.photoId, photoId),
  }
}

export function useHold() {
  const [hold] = useState(createHold)
  return hold
}
