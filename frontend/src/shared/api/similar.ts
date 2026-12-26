import type { ImageHubAsset } from './hub'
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
}

/** Groups in the first answer, and how many more each time. */
export const SIMILAR_GROUPS = 30

export const fetchSimilarPhotos = (limit: number) =>
  request<SimilarPhotos>(`/v1/image-hub/similar?limit=${limit}`)

/** Leaves out a group whose photos all stay, or shows it again. With the RAW files. */
export const keepSimilarPhotos = (assetIds: string[], kept: boolean) =>
  request<void>('/v1/image-hub/similar/keep', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds, kept }),
  })
