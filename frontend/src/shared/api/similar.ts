import type { ImageHubAsset, ImageHubAssetFilters } from './hub'
import { request } from './request'

export type SimilarShot = {
  asset: ImageHubAsset
  /** The RAW and the JPEG file, if there are both. */
  asset_ids: string[]
}

export type SimilarGroup = {
  shots: SimilarShot[]
  /** The photo that is probably worth keeping. */
  best_asset_id: string
}

export type SimilarPhotos = {
  groups: SimilarGroup[]
  /** Including the groups that are not in this answer. */
  total: number
  /** The photos that can be compared, and how many of them have been. */
  photos: number
  compared: number
}

/** Groups in the first answer, and how many more each time. */
export const SIMILAR_GROUPS = 30

export const similarPath = (source?: ImageHubAssetFilters['source'], limit = SIMILAR_GROUPS) =>
  `/v1/image-hub/similar?limit=${limit}${source ? `&source=${source}` : ''}`

/** An older server compares while it answers, so nothing waits after its answer. */
export const fetchSimilarPhotos = async (
  source?: ImageHubAssetFilters['source'],
  limit?: number
): Promise<SimilarPhotos> => ({
  photos: 0,
  compared: 0,
  ...(await request<Omit<SimilarPhotos, 'photos' | 'compared'>>(similarPath(source, limit))),
})

/** Leaves out a group whose photos all stay, or shows it again. With the RAW files. */
export const keepSimilarPhotos = (assetIds: string[], kept: boolean) =>
  request<void>('/v1/image-hub/similar/keep', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds, kept }),
  })
