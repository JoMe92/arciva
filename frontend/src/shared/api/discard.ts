import type { PhotoKind } from './photoKind'
import { request } from './request'

/** Phone photos that could go. All of this is only for a server with `phone-ai`. */

export type SortOutGroup = { photos: number; bytes: number }
export type SortOut = {
  everything: SortOutGroup
  /** What the AI suggests to delete. */
  suggested: SortOutGroup
  kinds: Partial<Record<PhotoKind, SortOutGroup>>
  /** Nobody knows whether these are from the phone. They are not in `everything`. */
  unknown: SortOutGroup
}

const NONE: SortOutGroup = { photos: 0, bytes: 0 }

export async function fetchSortOut(): Promise<SortOut> {
  const found = await request<Partial<SortOut>>('/v1/assets/sort-out')
  return {
    everything: found.everything ?? NONE,
    suggested: found.suggested ?? NONE,
    kinds: found.kinds ?? {},
    unknown: found.unknown ?? NONE,
  }
}

/**
 * Whether the user wants to keep these phone photos, so that nothing suggests to delete them.
 * Returns those that changed, with the other files of pairs, for taking it back.
 */
export const keepPhotos = (assetIds: string[], keep: boolean) =>
  request<{ changed: string[] }>('/v1/assets/keep', {
    method: 'PUT',
    body: JSON.stringify({ asset_ids: assetIds, keep }),
  })
