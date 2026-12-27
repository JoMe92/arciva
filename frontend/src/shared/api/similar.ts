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
  /** The photos that can be compared, and how many of them have been. */
  photos: number
  compared: number
}

/** An older server compares while it answers, so nothing waits after its answer. */
export const fetchSimilarPhotos = async (): Promise<SimilarPhotos> => ({
  photos: 0,
  compared: 0,
  ...(await request<Omit<SimilarPhotos, 'photos' | 'compared'>>('/v1/image-hub/similar')),
})
