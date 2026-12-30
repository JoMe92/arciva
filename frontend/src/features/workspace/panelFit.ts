import { useEffect, useRef, useState } from 'react'

export type Side = 'left' | 'right'
type Panel = { open: boolean; width: number; min: number }

/** Read the preference before the first render. Fitting a panel never writes its temporary width. */
export function usePanelWidth(key: string, fallback: number, min: number, max: number) {
  const [width, setWidth] = useState(() => {
    const stored = window.localStorage.getItem(key)
    const value = Number(stored)
    if (!stored || !Number.isFinite(value)) return fallback
    return Math.max(min, Math.min(value, max))
  })
  const saved = useRef(width)
  useEffect(() => {
    if (width === saved.current) return
    window.localStorage.setItem(key, String(width))
    saved.current = width
  }, [key, width])
  return [width, setWidth] as const
}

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
  if (room === null) return wish
  // Even above the minimum, two panels can crowd the grid into two columns.
  const forPhotos = Math.max(MIN_PHOTO_WIDTH, Math.ceil(room / 2))
  if (room - (wish.left ?? collapsed) - (wish.right ?? collapsed) >= forPhotos) return wish

  // Editing belongs to the photo in question, so the right panel stays longer.
  const side: Side | null = asked ?? (right.open ? 'right' : left.open ? 'left' : null)
  if (!side) return wish
  const panel = side === 'right' ? right : left
  const most = room - collapsed - forPhotos
  if (most < panel.min && !asked) return { left: null, right: null }
  const width = Math.max(panel.min, Math.min(panel.width, most))
  return side === 'right' ? { left: null, right: width } : { left: width, right: null }
}

/**
 * Only the default changes beside the assistant. A wider grid may still need larger
 * thumbnails to keep at most six columns, without changing the user's choice.
 */
export function fitGridSize(
  width: number,
  gap: number,
  chosen: number | null,
  besideAssistant: boolean
) {
  const min = Math.max(96, Math.floor((width - 5 * gap) / 6))
  const size = Math.max(min, chosen ?? (besideAssistant ? 140 : 190))
  return { min, size }
}
