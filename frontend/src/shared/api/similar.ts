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

export const fetchSimilarPhotos = () => request<SimilarPhotos>('/v1/image-hub/similar')
