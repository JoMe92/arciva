import type { Photo } from './types'

/** One pass in display order. Moving to a different photo in the same selection
 * leaves its actions and the list of photos known to the server unchanged.
 */
export function describeSelection(photos: readonly Photo[]) {
  const serverIds: string[] = []
  let firstServerName: string | undefined
  let allFromPhone = photos.length > 0
  let hasUnknownSource = false
  let onlyVideos = true
  let hasStack = false
  for (const photo of photos) {
    // A picture taken on a phone can already be on the server.
    if (!photo.onPhone) {
      if (!serverIds.length) firstServerName = photo.name
      serverIds.push(photo.id)
    }
    if (photo.source !== 'phone') allFromPhone = false
    if (photo.source === 'unknown') hasUnknownSource = true
    if (photo.type !== 'VIDEO') onlyVideos = false
    if (photo.stack) hasStack = true
  }
  return {
    serverIds,
    firstServerName,
    hasLocal: photos.length !== serverIds.length,
    allFromPhone,
    hasUnknownSource,
    onlyVideos,
    hasStack,
  }
}
