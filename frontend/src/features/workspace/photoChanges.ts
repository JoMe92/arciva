import type { AssetListItem, PhotoOrder } from '../../shared/api/assets'
import type { Photo } from './types'
import { t } from '../../shared/i18n'
import { indexPhotos, isWaiting, replacePhotos } from './projectIndex'

export { isWaiting } from './projectIndex'

/** Count hidden rejects before stacking. Keep the list itself until a photo drops out. */
export function filterPhotos(
  photos: Photo[],
  hideRejected: boolean,
  matches: (photo: Photo) => boolean
) {
  let filtered: Photo[] | undefined
  let rejected = 0
  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i]
    if (hideRejected && photo.rejected) rejected++
    else if (matches(photo)) {
      filtered?.push(photo)
      continue
    }
    filtered ??= photos.slice(0, i)
  }
  return { filtered: filtered ?? photos, rejected }
}

/** Photos that can be looked at come first, in a large import the others are hundreds. */
export function waitingLast(photos: Photo[]): Photo[] {
  const first = photos.findIndex(isWaiting)
  if (first < 0) return photos
  const ordered = photos.slice()
  const waiting = [photos[first]]
  let write = first
  for (let i = first + 1; i < photos.length; i++) {
    const photo = photos[i]
    if (isWaiting(photo)) waiting.push(photo)
    else ordered[write++] = photo
  }
  for (const photo of waiting) ordered[write++] = photo
  return ordered
}

// A rating replaces only the affected photos. Keep the others' display objects
// for as long as their source photos live, without retaining a closed project.
const stacked = new WeakMap<Photo, Photo>()

/** One photo for each pair of JPEG and RAW. */
export function stackPairs(photos: Photo[], index = indexPhotos(photos)): Photo[] {
  const displayType = t('JPEG + RAW')
  const shown: Photo[] = []
  for (const photo of photos) {
    const partner = photo.pairId && photo.pairedAssetId
    if (!partner) {
      shown.push(photo)
    } else if (photo.type === 'JPEG') {
      // The JPEG is ready long before its RAW file, and is shown until then.
      const raw = index.hasWaiting && index.get(partner)
      if (raw && isWaiting(raw)) shown.push({ ...photo, isStacked: false })
    } else if (!isWaiting(photo)) {
      let pair = stacked.get(photo)
      if (!pair || pair.displayType !== displayType) {
        pair = { ...photo, displayType, isStacked: true }
        stacked.set(photo, pair)
      }
      shown.push(pair)
    }
  }
  return shown
}

const byText = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0)

/** The orders of `_ORDERS` in the backend, as far as the list knows them. */
function comparePhotos(order: Exclude<PhotoOrder, 'added'>) {
  if (order === 'name')
    return (a: Photo, b: Photo) =>
      byText(a.name.toLowerCase(), b.name.toLowerCase()) || byText(a.id, b.id)

  // Most of the list is already sorted. Adjacent comparisons often share
  // a timestamp, so keep just the last parse for the duration of this sort.
  let previous: string | null = null
  let time = 0
  const timeOf = (date: string | null) => {
    if (date !== previous) {
      previous = date
      time = date ? Date.parse(date) : 0
    }
    return time
  }
  return (a: Photo, b: Photo) => {
    const newest = timeOf(b.date) - timeOf(a.date) || byText(b.name, a.name)
    return order === 'newest' ? newest : -newest
  }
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
  const merged = replacePhotos(photos, news, (photo, item) => {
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
  return [...added, ...merged].sort(comparePhotos(order))
}

/**
 * The workspace needs the new count immediately, before React applies the update.
 * An intervening edit or sort must still be applied to the latest list.
 */
export function prepareChanges(
  photos: Photo[],
  items: AssetListItem[],
  order: PhotoOrder,
  toPhoto: (item: AssetListItem, existing?: Photo) => Photo
) {
  const merged = mergeChanges(photos, items, order, toPhoto)
  return {
    merged,
    applyTo(current: Photo[], currentOrder: PhotoOrder) {
      return current === photos && currentOrder === order
        ? merged
        : mergeChanges(current, items, currentOrder, toPhoto)
    },
  }
}
