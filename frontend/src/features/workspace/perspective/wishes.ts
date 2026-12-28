import type { QuickFixCropState } from '../edits/crop'

/**
 * A crop becomes smaller if the perspective needs it, and has to grow again if it does not. What
 * was wanted is only known until the page is loaded again, as it is not part of the edits.
 */
const MOST = 500
const wishes = new Map<string, QuickFixCropState>()

const keyOf = ({ rotation, aspectRatio, rect }: QuickFixCropState) =>
  JSON.stringify([rotation, aspectRatio, rect && [rect.x, rect.y, rect.width, rect.height]])

export function rememberWish(crop: QuickFixCropState, wanted: QuickFixCropState) {
  const key = keyOf(crop)
  if (key === keyOf(wanted)) return
  wishes.delete(key)
  wishes.set(key, wanted)
  if (wishes.size > MOST) wishes.delete(wishes.keys().next().value!)
}

export const wishFor = (crop: QuickFixCropState): QuickFixCropState | undefined =>
  wishes.get(keyOf(crop))
