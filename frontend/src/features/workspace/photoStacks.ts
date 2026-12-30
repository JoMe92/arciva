import type { PhotoStack } from '../../shared/api/photoStacks'
import type { Photo } from './types'

/** The stack of each photo. */
export function stacksByPhoto(stacks: PhotoStack[]): Map<string, PhotoStack> {
  const byPhoto = new Map<string, PhotoStack>()
  for (const stack of stacks) {
    for (const id of stack.asset_ids) byPhoto.set(id, stack)
  }
  return byPhoto
}

/** The filter summary needs the size of the unfiltered grid, without building a second grid. */
export function countWithStacks(
  photos: Photo[],
  byPhoto: Map<string, PhotoStack>,
  open: ReadonlySet<string>
): number {
  if (!byPhoto.size) return photos.length
  const counted = new Set<PhotoStack>()
  let count = photos.length
  for (const photo of photos) {
    const stack = byPhoto.get(photo.id)
    if (!stack || open.has(stack.cover_id)) continue
    if (counted.has(stack)) count--
    else counted.add(stack)
  }
  return count
}

/**
 * The photos of a list with those of a stack next to each other, at the place of the first
 * one. Of a closed stack, only the photo on top is left. `open` has the photos on top of
 * the open ones.
 */
export function arrangeStacks(
  photos: Photo[],
  byPhoto: Map<string, PhotoStack>,
  open: ReadonlySet<string>
): Photo[] {
  if (!byPhoto.size) return photos
  const members = new Map<PhotoStack, Photo[]>()
  for (const photo of photos) {
    const stack = byPhoto.get(photo.id)
    if (!stack) continue
    const group = members.get(stack)
    if (group) group.push(photo)
    else members.set(stack, [photo])
  }
  const placed = new Set<PhotoStack>()
  return photos.flatMap((photo) => {
    const stack = byPhoto.get(photo.id)
    const shown = stack && members.get(stack)!
    // The others may be filtered out.
    if (!stack || !shown || shown.length < 2) return photo
    if (placed.has(stack)) return []
    placed.add(stack)
    // On top is the RAW file, if the JPEG of the same shot is hidden.
    const cover =
      shown.find(
        ({ id, pairedAssetId }) => id === stack.cover_id || pairedAssetId === stack.cover_id
      ) ?? shown[0]
    const isOpen = open.has(stack.cover_id)
    const about = { coverId: stack.cover_id, count: shown.length, open: isOpen }
    const top = { ...cover, stack: { ...about, top: true } }
    if (!isOpen) return top
    return [
      top,
      ...shown.flatMap((other) =>
        other === cover ? [] : { ...other, stack: { ...about, top: false } }
      ),
    ]
  })
}

/** All photos that belong to the chosen ones: a closed stack brings what lies below. */
export function withStacked(chosen: Photo[], byPhoto: Map<string, PhotoStack>): string[] {
  return [
    ...new Set(
      chosen.flatMap((photo) =>
        photo.stack && !photo.stack.open ? byPhoto.get(photo.id)!.asset_ids : photo.id
      )
    ),
  ]
}
