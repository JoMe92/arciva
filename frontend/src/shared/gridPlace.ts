/** The photo that keeps its position on the screen when the layout of a grid changes. */
type Anchor = {
  index: number
  /** How far into the row of this photo the position is, in rows. */
  rows: number
  /** Distance of the position from the upper edge of the grid, in pixels. */
  at: number
}

/** Where a grid is, independent of its layout. Outlives the grid if its owner keeps it. */
export type GridPlace = {
  /** The list that the anchor belongs to. */
  key: string
  /** Null at the start of the list. */
  anchor: Anchor | null
  /** A photo that was opened, to be shown when the grid is visible again. */
  opened: number | null
}

export type GridLayout = {
  columns: number
  /** Distance from the start of one row to the start of the next. */
  stride: number
  /** Space before the first row. */
  offset: number
}

export const newPlace = (key = ''): GridPlace => ({ key, anchor: null, opened: null })

/** The first photo of the row at the upper edge, or of the next one if that shows more. */
export function topAnchor({ columns, stride, offset }: GridLayout, scrollTop: number): Anchor {
  const position = (scrollTop - offset) / stride
  const row = Math.max(0, Math.round(position))
  return { index: row * columns, rows: position - row, at: 0 }
}

/** The photo at a distance from the upper edge. */
export function anchorAt(
  { columns, stride, offset }: GridLayout,
  scrollTop: number,
  at: number,
  column: number
): Anchor {
  const position = (scrollTop + at - offset) / stride
  const row = Math.max(0, Math.floor(position))
  return { index: row * columns + column, rows: position - row, at }
}

export function scrollTopFor({ columns, stride, offset }: GridLayout, anchor: Anchor): number {
  const row = Math.floor(anchor.index / columns)
  return Math.max(0, offset + (row + anchor.rows) * stride - anchor.at)
}
