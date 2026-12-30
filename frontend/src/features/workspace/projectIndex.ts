import { buildDateTree } from './projectDates'
import { isNotUploaded } from './photoFacts'
import type { Photo } from './types'

/** Its picture is still missing, because the import goes on. */
export const isWaiting = (photo: Photo) =>
  !photo.thumbSrc && ['UPLOADING', 'QUEUED', 'PROCESSING'].includes(photo.status ?? '')

/** All displayed files before the filters. RAWs and JPEGs may count as one. */
function projectCalendar() {
  let last: { paired: boolean; tree: ReturnType<typeof buildDateTree> } | undefined
  return (displayed: Photo[], paired: boolean) => {
    if (!last || last.paired !== paired) last = { paired, tree: buildDateTree(displayed) }
    return last.tree
  }
}

/** Count files before pairing and filtering. A rating changes none of these totals. */
function layoutOf(photos: Photo[]) {
  const positions = new Map<string, number>()
  const pairs = new Map<string, string>()
  let readyCount = 0
  let phoneCount = 0
  let uploaded = 0
  let waiting = 0
  let processing = 0
  photos.forEach((photo, i) => {
    const missing = isNotUploaded(photo)
    if (!missing) uploaded++
    if (photo.status === 'READY') readyCount++
    if (photo.source === 'phone') phoneCount++
    if (isWaiting(photo)) {
      // Missing uploads still go last, but no processing is in progress for them.
      waiting++
      if (!missing) processing++
    }
    positions.set(photo.id, i)
    if (photo.pairedAssetId) pairs.set(photo.id, photo.pairedAssetId)
  })
  return {
    positions,
    pairs,
    readyCount,
    phoneCount,
    uploaded,
    waiting,
    processing,
    dates: projectCalendar(),
  }
}

const layouts = new WeakMap<Photo[], ReturnType<typeof layoutOf>>()

function layoutFor(photos: Photo[]) {
  let layout = layouts.get(photos)
  if (!layout) {
    layout = layoutOf(photos)
    layouts.set(photos, layout)
  }
  return layout
}

export function indexPhotos(photos: Photo[]) {
  const { positions, pairs, readyCount, phoneCount, uploaded, waiting, processing, dates } =
    layoutFor(photos)
  return {
    positions,
    pairs,
    readyCount,
    phoneCount,
    uploaded,
    dates,
    hasWaiting: waiting > 0,
    photosWait: processing > 0,
    get(id: string) {
      const i = positions.get(id)
      return i === undefined ? undefined : photos[i]
    },
  }
}

/** Apply the server order to the current photos, including edits made while waiting. */
export function orderPhotos(photos: Photo[], ids: readonly string[]): Photo[] {
  if (photos.length < 2 || !ids.length) return photos
  const layout = layoutFor(photos)
  const { positions } = layout
  // A repeated ID has no unique position. Keep the stable order of all copies.
  if (positions.size !== photos.length) {
    const rank = new Map<string, number>()
    ids.forEach((id, i) => rank.set(id, i))
    const place = (photo: Photo) => rank.get(photo.id) ?? ids.length
    return photos.slice().sort((a, b) => place(a) - place(b))
  }
  if (photos.length === ids.length && photos.every((photo, i) => photo.id === ids[i])) return photos

  const seen = new Uint8Array(photos.length)
  const ordered: Photo[] = []
  // As in the previous rank map, the last occurrence in the answer wins.
  for (let i = ids.length - 1; i >= 0; i--) {
    const position = positions.get(ids[i])
    if (position === undefined || seen[position]) continue
    seen[position] = 1
    ordered.push(photos[position])
  }
  ordered.reverse()
  // Imports newer than the answer follow the known files in their original order.
  if (ordered.length < photos.length) {
    for (let i = 0; i < photos.length; i++) {
      if (!seen[i]) ordered.push(photos[i])
    }
  }

  // Every current file occurs exactly once. Pair links, counts and the calendar
  // depend on the files, not their order. Only the positions need a new map.
  const nextPositions = new Map<string, number>()
  ordered.forEach((photo, i) => nextPositions.set(photo.id, i))
  layouts.set(ordered, { ...layout, positions: nextPositions })
  return ordered
}

/**
 * For a few matches, sort their file positions instead of checking the whole
 * project. Use a conservative cutoff before sorting costs more than a scan.
 * Keep positions only, so a new rating always comes from the current list.
 */
export function matchingPositions(
  positions: ReadonlyMap<string, number>,
  matches: ReadonlySet<string> | null,
  ranks: ReadonlyMap<string, number> | null
): number[] | null {
  if (!matches || matches.size * 10 > positions.size) return null
  const hits: number[] = []
  // A search by meaning has its own order, independent of the project order.
  const ids = ranks
    ? [...matches].sort((a, b) => (ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity))
    : matches
  for (const id of ids) {
    const position = positions.get(id)
    // The full list may still be loading, or a match may have left the project.
    if (position !== undefined) hits.push(position)
  }
  return ranks ? hits : hits.sort((a, b) => a - b)
}

/** A sparse change touches only data for the IDs it names. Never mutate a published list. */
export function replacePhotos<T>(
  photos: Photo[],
  changes: ReadonlyMap<string, T>,
  apply: (photo: Photo, change: T) => Photo
): Photo[] {
  if (!changes.size) return photos
  const layout = layoutFor(photos)
  const { positions } = layout
  let { readyCount, phoneCount, uploaded, waiting, processing } = layout
  let result = photos
  let reuse = true
  let keepDates = true
  for (const [id, change] of changes) {
    const index = positions.get(id)
    if (index === undefined) continue
    const before = photos[index]
    const after = apply(before, change)
    if (before === after) continue
    if (result === photos) result = photos.slice()
    result[index] = after
    // New IDs or pair links need new maps. Other changes keep the file positions.
    reuse &&= before.id === after.id && before.pairedAssetId === after.pairedAssetId
    if (!reuse) continue
    const wasWaiting = isWaiting(before)
    const nowWaiting = isWaiting(after)
    const wasUploaded = !isNotUploaded(before)
    const nowUploaded = !isNotUploaded(after)
    waiting += Number(nowWaiting) - Number(wasWaiting)
    processing += Number(nowWaiting && nowUploaded) - Number(wasWaiting && wasUploaded)
    uploaded += Number(nowUploaded) - Number(wasUploaded)

    // Waiting files move to the end of the grid. Only pairing can change which
    // file represents a shot in the calendar when its thumbnail arrives.
    keepDates &&=
      before.type === after.type &&
      before.pairId === after.pairId &&
      before.capturedAt === after.capturedAt &&
      before.uploadedAt === after.uploadedAt &&
      before.date === after.date &&
      wasUploaded === nowUploaded &&
      (wasWaiting === nowWaiting || (!layout.pairs.size && positions.size === photos.length))
    // Processing can finish after the thumbnail arrives, without moving the photo.
    if (before.status !== after.status)
      readyCount += Number(after.status === 'READY') - Number(before.status === 'READY')
    if (before.source !== after.source)
      phoneCount += Number(after.source === 'phone') - Number(before.source === 'phone')
  }
  if (reuse && result !== photos) {
    const unchanged =
      keepDates &&
      readyCount === layout.readyCount &&
      phoneCount === layout.phoneCount &&
      uploaded === layout.uploaded &&
      waiting === layout.waiting &&
      processing === layout.processing
    layouts.set(
      result,
      unchanged
        ? layout
        : {
            ...layout,
            readyCount,
            phoneCount,
            uploaded,
            waiting,
            processing,
            dates: keepDates ? layout.dates : projectCalendar(),
          }
    )
  }
  return result
}
