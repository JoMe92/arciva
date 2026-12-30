import type { ClientFilter, ClientReview, GalleryPhotoFeedback } from '../../shared/api/galleries'
import { feedbackActive, matchesReview } from '../galleries/ClientFeedbackFilters'
import type { Photo } from './types'

export type ClientFeedback = Pick<
  GalleryPhotoFeedback,
  'chosen' | 'open_comments' | 'galleries' | 'reviews'
> & {
  /** All reviews remain available in the inspector, including those from the other file. */
  matches?: ClientReview[]
  matchingOpen?: number
}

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
        reviews:
          own.reviews || other.reviews
            ? [...(own.reviews ?? []), ...(other.reviews ?? [])]
            : undefined,
      },
    }
  })
}

/** Older servers know these three independent totals but cannot join two of them by visitor. */
function legacyMatch(item: GalleryPhotoFeedback, filter: ClientFilter) {
  if (filter.stars !== undefined || filter.gallery || filter.visitor !== undefined || filter.marked)
    return false
  if (filter.chosen) return !filter.comment && item.chosen
  if (filter.comment === 'any') return item.galleries.length > 0
  return filter.comment === 'open' && item.open_comments > 0
}

/**
 * Test each source file independently before reducing a pair to one result.
 * Use the matching file as the edit target even when it isn't the usual cover.
 */
export function filterByClient(
  tiles: Photo[],
  files: Photo[],
  feedback: GalleryPhotoFeedback[] | undefined,
  filter: ClientFilter,
  requested?: string
): Photo[] {
  if (!feedbackActive(filter)) {
    if (!requested) return tiles
    const file = files.find((photo) => photo.id === requested)
    if (!file) return tiles
    return tiles.map((tile) =>
      tile.isStacked && tile.pairedAssetId === requested
        ? { ...file, isStacked: true, displayType: file.type, feedback: tile.feedback }
        : tile
    )
  }
  const byPhoto = new Map(feedback?.map((item) => [item.asset_id, item]))
  const matches = new Map<string, { file: Photo; reviews: ClientReview[] }>()
  const needsReview = feedbackActive({ ...filter, mine: undefined })
  for (const file of files) {
    if (filter.mine && file.rating !== filter.mine) continue
    const item = byPhoto.get(file.id)
    const reviews = item?.reviews?.filter((review) => matchesReview(review, filter))
    if (needsReview && !(reviews ? reviews.length : item && legacyMatch(item, filter))) continue
    matches.set(file.id, { file, reviews: reviews ?? [] })
  }
  return tiles.flatMap((tile): Photo[] => {
    const own = matches.get(tile.id)
    const other = tile.isStacked && tile.pairedAssetId ? matches.get(tile.pairedAssetId) : undefined
    if (!own && !other) return []
    const target = other && (!own || other.file.id === requested) ? other.file : tile
    const reviews = [...(own?.reviews ?? []), ...(other?.reviews ?? [])]
    const matchingOpen =
      needsReview && reviews.length
        ? reviews.reduce(
            (total, row) =>
              total + (filter.comment === 'done' ? 0 : filter.marked ? row.open_marked : row.open),
            0
          )
        : undefined
    return [
      {
        ...target,
        isStacked: tile.isStacked,
        displayType: tile.isStacked && (!own || !other) ? target.type : tile.displayType,
        feedback: tile.feedback && { ...tile.feedback, matches: reviews, matchingOpen },
      },
    ]
  })
}
