import type { PrintLayout, PrintPaper } from '../../shared/api/exports'
import { t } from '../../shared/i18n'

const KEY = 'workspace-print-layout'

/** Shortest and longest side in millimetres, as in `print_pages.py` of the server. */
export const PAPERS: Record<PrintPaper, { label: string; size: [number, number] }> = {
  A4: { label: 'A4', size: [210, 297] },
  A3: { label: 'A3', size: [297, 420] },
  A5: { label: 'A5', size: [148, 210] },
  letter: { label: t('US Letter'), size: [215.9, 279.4] },
  '10x15': { label: t('10 × 15 cm'), size: [100, 150] },
  '13x18': { label: t('13 × 18 cm'), size: [130, 180] },
}

/** Columns and rows on upright paper. */
const GRIDS: Record<PrintLayout['perPage'], [number, number]> = {
  1: [1, 1],
  2: [1, 2],
  4: [2, 2],
  6: [2, 3],
  9: [3, 3],
  12: [3, 4],
  20: [4, 5],
}
export const PER_PAGE = Object.keys(GRIDS).map(Number) as PrintLayout['perPage'][]
const CAPTION = 6
const SMALLEST = 10

export const FIRST_LAYOUT: PrintLayout = {
  paper: 'A4',
  landscape: false,
  perPage: 1,
  margin: 10,
  gap: 5,
  fill: false,
  turn: true,
  caption: 'none',
}

export type Place = { x: number; y: number; width: number; height: number }

/** The page and the places of its photos, in millimetres. */
export function pageOf(layout: PrintLayout) {
  const { margin, gap } = layout
  let [width, height] = PAPERS[layout.paper].size
  let [columns, rows] = GRIDS[layout.perPage]
  if (layout.landscape) {
    ;[width, height] = [height, width]
    ;[columns, rows] = [rows, columns]
  }
  const caption = layout.caption === 'none' ? 0 : CAPTION
  const placeWidth = (width - 2 * margin - (columns - 1) * gap) / columns
  const rowHeight = (height - 2 * margin - (rows - 1) * gap) / rows
  const places: Place[] = Array.from({ length: columns * rows }, (_, index) => ({
    x: margin + (index % columns) * (placeWidth + gap),
    y: margin + Math.floor(index / columns) * (rowHeight + gap),
    width: placeWidth,
    height: rowHeight - caption,
  }))
  return { width, height, places, hasRoom: Math.min(placeWidth, rowHeight - caption) >= SMALLEST }
}

export function lastPrintLayout(): PrintLayout {
  try {
    const last = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as PrintLayout | null
    if (last && last.paper in PAPERS && last.perPage in GRIDS) return { ...FIRST_LAYOUT, ...last }
  } catch {
    // Start with the usual layout.
  }
  return FIRST_LAYOUT
}

export function rememberPrintLayout(layout: PrintLayout) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(layout))
  } catch {
    // The next time starts with the usual layout.
  }
}
