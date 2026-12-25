import { withBase } from './base'
import type { ImageHubAssetFilters } from './hub'
import { errorFrom } from './request'
import { send } from './send'

export type SmartAlbum = { id: string; name: string; filters: ImageHubAssetFilters }

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await send(withBase(`/v1/smart-albums${path}`)!, {
    credentials: 'include',
    ...init,
  })
  if (!res.ok) throw await errorFrom(res)
  return res
}

export const fetchAlbums = async (): Promise<SmartAlbum[]> => (await request('')).json()

/** Replaces the filters of the album of the same name, if there is one. */
export const saveAlbum = async (album: Omit<SmartAlbum, 'id'>): Promise<SmartAlbum> =>
  (
    await request('', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(album),
    })
  ).json()

export async function deleteAlbum(id: string): Promise<void> {
  await request(`/${id}`, { method: 'DELETE' })
}
