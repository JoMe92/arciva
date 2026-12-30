import type { AssetListItem, PhotoOrder } from '../../shared/api/assets'
import type { Photo } from './types'
import { localTimeZone } from '../../shared/format'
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
  const waiting = photos.filter(isWaiting)
  return waiting.length ? [...photos.filter((photo) => !isWaiting(photo)), ...waiting] : photos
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
function comparePhotos(order: Exclude<PhotoOrder, 'added'>, invalidDate: () => void) {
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
      if (Number.isNaN(time)) invalidDate()
    }
    return time
  }
  return (a: Photo, b: Photo) => {
    const newest = timeOf(b.date) - timeOf(a.date) || byText(b.name, a.name)
    return order === 'newest' ? newest : -newest
  }
}

// Server order can differ from local date and filename comparisons. Only trust
// immutable lists that have already been sorted here, in the same time zone.
const sorted = new WeakMap<Photo[], string>()

function insertChanges(
  photos: Photo[],
  merged: Photo[],
  added: Photo[],
  moved: number[],
  compare: (a: Photo, b: Photo) => number
) {
  // A full stable sort starts with the new files, then the previous list.
  // For equal keys a corrected photo keeps its old place among its peers.
  const pending = added.map((photo) => ({ photo, from: -1 }))
  for (const from of moved) pending.push({ photo: merged[from], from })
  pending.sort((a, b) => compare(a.photo, b.photo) || a.from - b.from)

  moved.sort((a, b) => a - b)
  let skip = 0
  const result = new Array<Photo>(merged.length + added.length)
  let read = 0
  let write = 0
  const copyUntil = (end: number) => {
    for (; read < end; read++) {
      if (read === moved[skip]) skip++
      else result[write++] = merged[read]
    }
  }
  for (const { photo, from } of pending) {
    // Search the original order, before any of the changed dates took effect.
    let low = read
    let high = photos.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      const diff = compare(photos[mid], photo)
      if (diff < 0 || (diff === 0 && mid < from)) low = mid + 1
      else high = mid
    }
    copyUntil(low)
    result[write++] = photo
  }
  copyUntil(photos.length)
  return result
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
  const moved: number[] = []
  const merged = replacePhotos(photos, news, (photo, item, index) => {
    news.delete(photo.id)
    const next = toPhoto(item, photo)
    // The capture date is only known once the photo is processed.
    if (next.date !== photo.date || next.name !== photo.name) moved.push(index)
    return next
  })
  // In the order of the answer, which is that of the list.
  const added = items.filter((item) => news.has(item.id)).map((item) => toPhoto(item))
  if (order === 'added') return added.length ? [...added, ...merged] : merged
  const previous = sorted.get(photos)
  const changes = added.length + moved.length
  if (!changes) {
    if (previous) sorted.set(merged, previous)
    return merged
  }

  // Invalid dates fall back to filename comparisons, which can break transitivity.
  let valid = true
  const compare = comparePhotos(order, () => {
    valid = false
  })
  // For small lists a full sort is cheap. Avoid looking up the time zone.
  if (photos.length < 1000) return [...added, ...merged].sort(compare)
  const key = order === 'name' ? order : order + localTimeZone()
  // Many binary searches can cost more than sorting the whole list.
  if (previous === key && changes * 32 <= photos.length) {
    const result = insertChanges(photos, merged, added, moved, compare)
    if (valid) {
      sorted.set(result, key)
      return result
    }
  }
  const result = [...added, ...merged].sort(compare)
  if (valid) sorted.set(result, key)
  return result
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
