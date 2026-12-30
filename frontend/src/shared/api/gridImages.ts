import { connection } from '../imageConnection'
import { withBase } from './base'

/** Grid files are limited by their long edge. Width descriptors are always horizontal. */
export function gridSrcSet(item: {
  thumb_url?: string | null
  medium_url?: string | null
  grid_url?: string | null
  width?: number | null
  height?: number | null
}): string | undefined {
  const { width, height } = item
  const sizes = [
    [item.thumb_url, 256],
    [item.medium_url, 512],
    [item.grid_url, 1024],
  ] as const
  const entries = new Map<number, string>()
  for (const [url, edge] of sizes) {
    if (!url) continue
    // Same rounding as photo::fit. Small originals are never enlarged.
    const pixels =
      width && height
        ? Math.max(1, Math.round(width * Math.min(1, edge / Math.max(width, height))))
        : edge
    if (!entries.has(pixels)) entries.set(pixels, `${withBase(url)} ${pixels}w`)
  }
  return entries.size > 1 ? [...entries.values()].join(', ') : undefined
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
