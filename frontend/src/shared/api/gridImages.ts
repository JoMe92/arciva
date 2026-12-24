import { withBase } from './base'

/** Lets the browser load the smallest grid image that looks sharp. */
export function gridSrcSet(item: {
  thumb_url?: string | null
  medium_url?: string | null
  grid_url?: string | null
}): string | undefined {
  const sizes = [
    [item.thumb_url, 256],
    // Up to 600 px it still looks sharp, and the next one is three times the data.
    [item.medium_url, 600],
    [item.grid_url, 1024],
  ] as const
  const entries = sizes.flatMap(([url, width]) => (url ? [`${withBase(url)} ${width}w`] : []))
  return entries.length > 1 ? entries.join(', ') : undefined
}
