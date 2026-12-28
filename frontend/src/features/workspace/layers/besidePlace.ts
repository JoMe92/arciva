/** In pixels, from the top left of the photo. */
export type Box = { left: number; top: number; right: number; bottom: number }
type Size = { width: number; height: number }

/** Between the message and the place. */
const GAP = 12
/** To the edge of what is visible. */
const MARGIN = 8

const between = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(value, Math.max(least, most)))
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

/** What both have in common, or null. */
export function shared(a: Box, b: Box): Box | null {
  const box = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  }
  return box.right > box.left && box.bottom > box.top ? box : null
}

/** Whether a message with this top left lies on the place. */
export const covers = (
  { width, height }: Size,
  { left, top }: { left: number; top: number },
  place: Box | null
) => place !== null && overlap({ left, top, right: left + width, bottom: top + height }, place) > 0

/**
 * The top left of a message that lies inside of `visible` and does not cover `place`: below it
 * if possible, otherwise above or beside it. If there is no such room, it covers as little as
 * possible.
 */
export function besidePlace(
  { width, height }: Size,
  place: Box | null,
  visible: Box
): { left: number; top: number } {
  const inside = (left: number, top: number) => ({
    left: between(left, visible.left + MARGIN, visible.right - MARGIN - width),
    top: between(top, visible.top + MARGIN, visible.bottom - MARGIN - height),
  })
  const seen = place && shared(place, visible)
  if (!seen) {
    const middle = (visible.left + visible.right - width) / 2
    return inside(middle, visible.bottom - height - MARGIN)
  }
  const x = (seen.left + seen.right - width) / 2
  const y = (seen.top + seen.bottom - height) / 2
  const places = [
    inside(x, seen.bottom + GAP),
    inside(x, seen.top - GAP - height),
    inside(seen.right + GAP, y),
    inside(seen.left - GAP - width, y),
  ]
  const covered = places.map(({ left, top }) =>
    overlap({ left, top, right: left + width, bottom: top + height }, seen)
  )
  return places[covered.indexOf(Math.min(...covered))]
}
