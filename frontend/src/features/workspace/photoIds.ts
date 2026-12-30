import { onPhotoId } from '../../shared/library'
import type { Photo } from './types'

/** The IDs that photos of the phone have got since the page was loaded. */
const later = new Map<string, string>()

// Before every page, so that they can already ask when they hear of it.
onPhotoId(({ from, to }) => {
  for (const [first, id] of later) if (id === from) later.set(first, to)
  later.set(from, to)
  later.delete(to)
})

/** For IDs that were noted a while ago, for example in a step that is undone now. */
export const photoIdNow = (id: string) => later.get(id) ?? id

export const byIdNow = <T>(values: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(values).map(([id, value]) => [photoIdNow(id), value]))

/** The set with the new ID, or the same one if it does not have the old one. */
export function followSet(ids: Set<string>, from: string, to: string): Set<string> {
  return ids.has(from) ? new Set([...ids].map((id) => (id === from ? to : id))) : ids
}

/** A state under the new ID. What is there already counts. */
export function followKey<T>(values: Record<string, T>, from: string, to: string) {
  if (!(from in values)) return values
  const { [from]: moved, ...rest } = values
  return { [to]: moved, ...rest }
}

/** A list after the ID of a photo has changed. If the server had the file already, one is left. */
export function followList(photos: Photo[], from: string, to: string): Photo[] {
  if (!photos.some(({ id, pairedAssetId }) => id === from || pairedAssetId === from)) return photos
  const known = photos.some(({ id }) => id === to)
  const next = (value?: string | null) => value?.replaceAll(from, to) ?? null
  return photos.flatMap((photo) => {
    if (photo.pairedAssetId === from) return { ...photo, pairedAssetId: to }
    if (photo.id !== from) return photo
    if (known) return []
    return {
      ...photo,
      id: to,
      thumbSrc: next(photo.thumbSrc),
      gridImages: photo.gridImages
        ? {
            ...photo.gridImages,
            thumb_url: next(photo.gridImages.thumb_url),
            medium_url: next(photo.gridImages.medium_url),
            grid_url: next(photo.gridImages.grid_url),
          }
        : null,
      gridSrc: next(photo.gridSrc),
      previewSrc: next(photo.previewSrc),
      stackPrimaryAssetId: next(photo.stackPrimaryAssetId),
    }
  })
}
