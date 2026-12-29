import type { GalleryPhotoFeedback } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import type { Photo } from './types'

export const clientFilters = {
  open: t('Open requests'),
  comments: t('With comments'),
  chosen: t('Selected by the client'),
}
export type ClientFilter = keyof typeof clientFilters
export type ClientFeedback = Pick<GalleryPhotoFeedback, 'chosen' | 'open_comments' | 'galleries'>

/** A stacked JPEG and RAW are one tile. The comments still belong to separate copies. */
export function withFeedback(photos: Photo[], feedback?: GalleryPhotoFeedback[]): Photo[] {
  if (!feedback?.length) return photos
  const byPhoto = new Map(feedback.map((item) => [item.asset_id, item]))
  return photos.map((photo) => {
    const own = byPhoto.get(photo.id)
    const other = photo.isStacked && photo.pairedAssetId && byPhoto.get(photo.pairedAssetId)
    if (!other) return own ? { ...photo, feedback: own } : photo
    if (!own) return { ...photo, feedback: other }
    return {
      ...photo,
      feedback: {
        chosen: own.chosen || other.chosen,
        open_comments: own.open_comments + other.open_comments,
        galleries: [...new Set([...own.galleries, ...other.galleries])],
      },
    }
  })
}

export function matchesClient(photo: Photo, filter: ClientFilter): boolean {
  const item = photo.feedback
  if (!item) return false
  if (filter === 'chosen') return item.chosen
  if (filter === 'comments') return item.galleries.length > 0
  return item.open_comments > 0
}
