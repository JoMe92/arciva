import { connection } from '../imageConnection'
import { withBase } from './base'

export type GridImages = {
  thumb_url?: string | null
  medium_url?: string | null
  grid_url?: string | null
  width?: number | null
  height?: number | null
}

/** Grid files are limited by their long edge. Width descriptors are always horizontal. */
function pixels({ width, height }: GridImages, edge: number) {
  // Same rounding as photo::fit. Small originals are never enlarged.
  return width && height
    ? Math.max(1, Math.round(width * Math.min(1, edge / Math.max(width, height))))
    : edge
}

/** Keep only the inputs for a tile, never the asset with all its edits. */
export function gridImages(item: GridImages): GridImages | null {
  const { thumb_url, medium_url, grid_url, width, height } = item
  const first = thumb_url ? 256 : medium_url ? 512 : 1024
  const last = grid_url ? 1024 : medium_url ? 512 : 256
  // Widths grow monotonically. If the extremes coincide there is no choice.
  if (first >= last || pixels(item, first) === pixels(item, last)) return null
  return { thumb_url, medium_url, grid_url, width, height }
}

export function gridSrcSet(item: GridImages): string | undefined {
  const small = item.thumb_url ? pixels(item, 256) : 0
  const medium = item.medium_url ? pixels(item, 512) : 0
  const large = item.grid_url ? pixels(item, 1024) : 0
  const entries: string[] = []
  if (small) entries.push(`${withBase(item.thumb_url)} ${small}w`)
  if (medium && medium !== small) entries.push(`${withBase(item.medium_url)} ${medium}w`)
  if (large && large !== medium && large !== small)
    entries.push(`${withBase(item.grid_url)} ${large}w`)
  return entries.length > 1 ? entries.join(', ') : undefined
}

/** How wide the picture itself is, including the part cropped off by object-cover. */
export function gridSizes(
  width: number,
  height: number,
  aspect: number | null | undefined,
  fit: 'contain' | 'cover'
): string {
  const ratio = aspect || 1
  const across =
    fit === 'contain' ? Math.min(width, height * ratio) : Math.max(width, height * ratio)
  // Keep the existing tolerance for the 512 px file only. A 190 px tile at
  // 3x would otherwise need the 1024 px file for just 58 more pixels.
  const medium = Math.round(512 * Math.min(1, ratio))
  const density = window.devicePixelRatio || 1
  const pixels = across * density
  if (pixels > medium) {
    // At 3x, pixels outside a cropped tile can be the only reason to fetch the
    // large file. Respect Data Saver while keeping at least 1.5x for the crop.
    const save = fit === 'cover' && across * 1.5 <= medium && connection()?.saveData
    if (save || pixels <= medium * (600 / 512)) return `${medium / density}px`
  }
  return `${across}px`
}
