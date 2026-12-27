import { request } from './request'

/**
 * Where a photo comes from. Without a value, nobody has said. After a backup of the server was
 * restored, `unknown` photos could be from a phone, and the user has to say so.
 */
export type PhotoSource = 'phone' | 'not-phone' | 'unknown' | null

/** Returns what each photo had before, for taking it back. */
export const changePhotoSource = (assetIds: string[], source: PhotoSource) =>
  request<{ before: Record<string, PhotoSource> }>('/v1/assets/source', {
    method: 'PUT',
    body: JSON.stringify({ asset_ids: assetIds, source }),
  })
