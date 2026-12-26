import type { ImageHubAssetFilters } from './api/hub'

/** All photos, only those of a phone, or all others. */
export type SourceFilter = ImageHubAssetFilters['source']

const KEY = 'arciva:photo-source'

/** What this device showed last. Everything at first: a hidden default makes photos seem lost. */
export function rememberedSource(): SourceFilter {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'phone' || value === 'not-phone' ? value : undefined
  } catch {
    return undefined
  }
}

export const rememberedFilters = (): Pick<ImageHubAssetFilters, 'source'> | undefined => {
  const source = rememberedSource()
  return source && { source }
}

/** Only for what the user chooses. An album has its own filters, and must not replace it. */
export function rememberSource(source: SourceFilter) {
  try {
    if (source) localStorage.setItem(KEY, source)
    else localStorage.removeItem(KEY)
  } catch {
    // Then it counts until the page is closed.
  }
}
