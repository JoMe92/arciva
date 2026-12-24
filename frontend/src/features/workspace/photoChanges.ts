import type { AssetListItem, PhotoOrder } from '../../shared/api/assets'
import type { Photo } from './types'

/** Its picture is still missing, because the import goes on. */
export const isWaiting = (photo: Photo) =>
  !photo.thumbSrc && ['UPLOADING', 'QUEUED', 'PROCESSING'].includes(photo.status ?? '')

/** Photos that can be looked at come first, in a large import the others are hundreds. */
export function waitingLast(photos: Photo[]): Photo[] {
  const waiting = photos.filter(isWaiting)
  return waiting.length ? [...photos.filter((photo) => !isWaiting(photo)), ...waiting] : photos
}

/** One photo for each pair of JPEG and RAW. */
export function stackPairs(photos: Photo[]): Photo[] {
  const waiting = new Set(photos.filter(isWaiting).map((photo) => photo.id))
  return photos.flatMap((photo): Photo[] => {
    const partner = photo.pairId ? photo.pairedAssetId : null
    if (partner) {
      // The JPEG is ready long before its RAW file, and is shown until then.
      const alone = photo.type === 'JPEG' ? waiting.has(partner) : waiting.has(photo.id)
      if (alone !== (photo.type === 'JPEG')) return []
      if (!alone) return [{ ...photo, displayType: 'JPEG + RAW', isStacked: true }]
    }
    return [{ ...photo, displayType: photo.displayType ?? photo.type, isStacked: false }]
  })
}

const timeOf = (photo: Photo) => (photo.date ? Date.parse(photo.date) : 0)
const byText = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0)

/** The orders of `_ORDERS` in the backend, as far as the list knows them. */
const COMPARE: Record<Exclude<PhotoOrder, 'added'>, (a: Photo, b: Photo) => number> = {
  newest: (a, b) => timeOf(b) - timeOf(a) || byText(b.name, a.name),
  oldest: (a, b) => timeOf(a) - timeOf(b) || byText(a.name, b.name),
  name: (a, b) => byText(a.name.toLowerCase(), b.name.toLowerCase()) || byText(a.id, b.id),
}

/**
 * The list with the present state of some of its photos and with new ones in their place.
 * All other photos stay the same objects, so nothing is drawn again for them.
 */
export function mergeChanges(
  photos: Photo[],
  items: AssetListItem[],
  order: PhotoOrder,
  toPhoto: (item: AssetListItem, existing?: Photo) => Photo
): Photo[] {
  if (!items.length) return photos
  const news = new Map(items.map((item) => [item.id, item]))
  let moved = false
  const merged = photos.map((photo) => {
    const item = news.get(photo.id)
    if (!item) return photo
    news.delete(photo.id)
    const next = toPhoto(item, photo)
    // The capture date is only known once the photo is processed.
    moved ||= next.date !== photo.date || next.name !== photo.name
    return next
  })
  // In the order of the answer, which is that of the list.
  const added = items.filter((item) => news.has(item.id)).map((item) => toPhoto(item))
  if (order === 'added') return added.length ? [...added, ...merged] : merged
  if (!added.length && !moved) return merged
  return [...added, ...merged].sort(COMPARE[order])
}
