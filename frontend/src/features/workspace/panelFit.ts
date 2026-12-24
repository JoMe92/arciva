export type Side = 'left' | 'right'
type Panel = { open: boolean; width: number; min: number }

/** Below this, the photo between the panels is too small to work with. */
export const MIN_PHOTO_WIDTH = 360

/**
 * Which side panels fit while the assistant takes a part of the screen. The choice of the
 * user is only set aside, so the panels are back when there is room again. `asked` is the
 * panel somebody has opened in spite of it.
 */
export function fitPanels(
  /** Without the handles. Null if nothing takes room away. */
  room: number | null,
  left: Panel,
  right: Panel,
  collapsed: number,
  asked: Side | null
): { left: number | null; right: number | null } {
  const wish = {
    left: left.open ? left.width : null,
    right: right.open ? right.width : null,
  }
  const photo = (l: number | null, r: number | null) =>
    (room ?? 0) - (l ?? collapsed) - (r ?? collapsed)
  if (room === null || photo(wish.left, wish.right) >= MIN_PHOTO_WIDTH) return wish

  // Editing belongs to the photo in question, so the right panel stays longer.
  const side: Side | null = asked ?? (right.open ? 'right' : left.open ? 'left' : null)
  if (!side) return wish
  const panel = side === 'right' ? right : left
  const most = room - collapsed - MIN_PHOTO_WIDTH
  if (most < panel.min && !asked) return { left: null, right: null }
  const width = Math.max(panel.min, Math.min(panel.width, most))
  return side === 'right' ? { left: null, right: width } : { left: width, right: null }
}
