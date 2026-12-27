import { request } from './request'

/** What a photo of a phone shows. The rest are photos. */
export type PhotoKind = 'photo' | 'screenshot' | 'document' | 'note' | 'received'
export type KindBefore = { kind: PhotoKind | null; by: 'rule' | 'model' | 'ai' | 'user' | null }

/** Null lets Arciva find it out again. Returns what each photo had before. */
export const changePhotoKind = (assetIds: string[], kind: PhotoKind | null) =>
  request<{ before: Record<string, KindBefore> }>('/v1/assets/kinds', {
    method: 'PUT',
    body: JSON.stringify({ asset_ids: assetIds, kind }),
  })

export type KindsState = {
  /** Photos of a phone from before there were kinds. */
  unsorted: number
  /** Without the recognition of things, nobody finds documents and notes. */
  finds_documents: boolean
}

export const fetchKindsState = () => request<KindsState>('/v1/assets/kinds')
/** Runs in the background. */
export const sortUnsorted = () => request<KindsState>('/v1/assets/kinds', { method: 'POST' })
