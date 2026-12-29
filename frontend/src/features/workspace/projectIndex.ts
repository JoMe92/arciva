import { buildDateTree } from './projectDates'
import { isNotUploaded } from './photoFacts'
import type { Photo } from './types'

/** Its picture is still missing, because the import goes on. */
export const isWaiting = (photo: Photo) =>
  !photo.thumbSrc && ['UPLOADING', 'QUEUED', 'PROCESSING'].includes(photo.status ?? '')

/** Only positions and grouping are shared across ratings. Values come from the caller's list. */
function layoutOf(photos: Photo[]) {
  const positions = new Map<string, number>()
  const pairs = new Map<string, string>()
  photos.forEach((photo, i) => {
    positions.set(photo.id, i)
    if (photo.pairedAssetId) pairs.set(photo.id, photo.pairedAssetId)
  })
  let last: { paired: boolean; tree: ReturnType<typeof buildDateTree> } | undefined
  return {
    positions,
    pairs,
    /** All displayed files before the filters. RAWs and JPEGs may count as one. */
    dates(displayed: Photo[], paired: boolean) {
      if (!last || last.paired !== paired) last = { paired, tree: buildDateTree(displayed) }
      return last.tree
    },
  }
}

const layouts = new WeakMap<Photo[], ReturnType<typeof layoutOf>>()

export function indexPhotos(photos: Photo[]) {
  let layout = layouts.get(photos)
  if (!layout) {
    layout = layoutOf(photos)
    layouts.set(photos, layout)
  }
  const { positions } = layout
  return {
    ...layout,
    get(id: string) {
      const i = positions.get(id)
      return i === undefined ? undefined : photos[i]
    },
  }
}

// The same inputs as stackPairs, waitingLast and buildDateTree.
function samePlace(before: Photo, after: Photo) {
  return (
    before.id === after.id &&
    before.type === after.type &&
    before.pairId === after.pairId &&
    before.pairedAssetId === after.pairedAssetId &&
    before.capturedAt === after.capturedAt &&
    before.uploadedAt === after.uploadedAt &&
    before.date === after.date &&
    isWaiting(before) === isWaiting(after) &&
    isNotUploaded(before) === isNotUploaded(after)
  )
}

/** A sparse change touches only data for the IDs it names. Never mutate a published list. */
export function replacePhotos<T>(
  photos: Photo[],
  changes: ReadonlyMap<string, T>,
  apply: (photo: Photo, change: T) => Photo
): Photo[] {
  if (!changes.size) return photos
  const { positions } = indexPhotos(photos)
  let result = photos
  let reuse = true
  for (const [id, change] of changes) {
    const index = positions.get(id)
    if (index === undefined) continue
    const before = photos[index]
    const after = apply(before, change)
    if (before === after) continue
    if (result === photos) result = photos.slice()
    result[index] = after
    reuse &&= samePlace(before, after)
  }
  if (reuse && result !== photos) layouts.set(result, layouts.get(photos)!)
  return result
}
