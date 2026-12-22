import type { ImageHubAsset } from './hub'
import { request } from './request'

export type TrashPage = {
  assets: ImageHubAsset[]
  total: number
  next_cursor?: string | null
  /** Days until the server deletes a photo in the trash. */
  retention_days: number
}

const post = (path: string, body: object) =>
  request<{ changed: number }>(path, { method: 'POST', body: JSON.stringify(body) })

export const fetchTrash = (cursor?: string | null) =>
  request<TrashPage>(`/v1/trash${cursor ? `?cursor=${cursor}` : ''}`)

export const moveToTrash = (assetIds: string[]) => post('/v1/trash', { asset_ids: assetIds })

export const restoreFromTrash = (assetIds: string[]) =>
  post('/v1/trash/restore', { asset_ids: assetIds })

/** Deletes the given photos in the trash for good, or all of them. */
export const deleteForGood = (assetIds: string[] | 'all') =>
  post('/v1/trash/delete', assetIds === 'all' ? { all: true } : { asset_ids: assetIds })

export const removeFromProject = (projectId: string, assetIds: string[]) =>
  post(`/v1/projects/${projectId}/assets:remove`, { asset_ids: assetIds })

export const restoreToProject = (projectId: string, assetIds: string[]) =>
  post(`/v1/projects/${projectId}/assets:restore`, { asset_ids: assetIds })
