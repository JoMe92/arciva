import { scaleOf, type DateScale } from '../../shared/dateScale'
import { isNotUploaded } from './photoFacts'
import { photoDate } from './photoFinder'
import { cachedFilePositions } from './projectIndex'
import type { Photo } from './types'

type Scale = 'auto' | DateScale | null

function build(photos: Photo[], scale: Scale) {
  const shared = cachedFilePositions(photos)
  const positions = new Map<string, number>()
  const smallPictures: string[] = []
  let missingCount = 0
  let picked = 0
  let hasServerPhotos = false
  photos.forEach((photo, index) => {
    if (!shared) positions.set(photo.id, index)
    if (photo.thumbSrc) smallPictures.push(photo.thumbSrc)
    if (isNotUploaded(photo)) missingCount++
    if (photo.picked) picked++
    if (!photo.onPhone) hasServerPhotos = true
  })
  const dateScale = scale === 'auto' ? scaleOf(photos, photoDate) : scale
  return {
    photos,
    scale,
    positions: shared ?? positions,
    smallPictures,
    missingCount,
    picked,
    hasServerPhotos,
    dateScale,
  }
}

// Compare the actual result of filtering and stacking. Even lists of the same
// length may show different photos or the same photos in a different order.
function update(previous: ReturnType<typeof build>, photos: Photo[]) {
  if (previous.photos.length !== photos.length) return
  let picked = previous.picked
  for (let i = 0; i < photos.length; i++) {
    const before = previous.photos[i]
    const after = photos[i]
    if (before === after) continue
    if (
      before.id !== after.id ||
      before.thumbSrc !== after.thumbSrc ||
      before.onPhone !== after.onPhone ||
      isNotUploaded(before) !== isNotUploaded(after) ||
      photoDate(before) !== photoDate(after)
    )
      return
    if (before.picked !== after.picked) picked += after.picked ? 1 : -1
  }
  return { ...previous, photos, picked }
}

/** Keep just the last visible list per workspace. Never modify a published index. */
export function createVisibleIndex() {
  let last: ReturnType<typeof build> | undefined
  return (photos: Photo[], scale: Scale) => {
    const reused = last && last.scale === scale ? update(last, photos) : undefined
    last = reused ?? build(photos, scale)
    return last
  }
}
