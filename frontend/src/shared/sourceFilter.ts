import type { ImageHubAssetFilters } from './api/hub'
import type { PhotoKind } from './api/photoKind'
import { isKind } from './photoKinds'

/**
 * All photos, only those of a phone, or only one kind of them, or all others. `unknown` are
 * those of the others that could be from a phone.
 */
export type SourceFilter = ImageHubAssetFilters['source']

const KEY = 'arciva:photo-source'

/** The kind in `phone:document`. */
export const kindIn = (source: SourceFilter): PhotoKind | undefined => {
  const kind = source?.split(':')[1]
  return isKind(kind) ? kind : undefined
}

/** Whether the filter shows a photo, as the server decides it. */
export function showsSource(
  filter: SourceFilter,
  photo: { source?: string | null; kind?: string | null }
) {
  if (!filter) return true
  if (filter === 'not-phone') return photo.source !== 'phone'
  if (filter === 'unknown') return photo.source === 'unknown'
  const kind = kindIn(filter)
  return photo.source === 'phone' && (!kind || (photo.kind ?? 'photo') === kind)
}

/**
 * What this device showed last. Everything at first: a hidden default makes photos seem lost.
 * One kind, or what nobody knows, is only looked at for a moment, so it is not remembered.
 */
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
  if (kindIn(source) || source === 'unknown') return
  try {
    if (source) localStorage.setItem(KEY, source)
    else localStorage.removeItem(KEY)
  } catch {
    // Then it counts until the page is closed.
  }
}
