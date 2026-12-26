import { request } from './request'

/** Where a photo comes from. Without a value, nobody has said. */
export type PhotoSource = 'phone' | 'not-phone' | null

/** Returns what each photo had before, for taking it back. */
export const changePhotoSource = (assetIds: string[], source: PhotoSource) =>
  request<{ before: Record<string, PhotoSource> }>('/v1/assets/source', {
    method: 'PUT',
    body: JSON.stringify({ asset_ids: assetIds, source }),
  })
