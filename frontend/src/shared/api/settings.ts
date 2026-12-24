import { withBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'

export type MetadataInheritanceMode = 'always' | 'ask' | 'never'

export type ImageHubSettings = {
  metadata_inheritance: MetadataInheritanceMode
}

/** Whether RAW and JPEG of a shot are one photo, in the library and in projects. */
export type PairSettings = { stack_pairs: boolean }

export const PAIR_SETTINGS_KEY = ['pair-settings']

export const fetchPairSettings = () => request<PairSettings>('/v1/settings/pairs')

export const changePairSettings = (settings: PairSettings) =>
  request<PairSettings>('/v1/settings/pairs', { method: 'PUT', body: JSON.stringify(settings) })

export async function getImageHubSettings(): Promise<ImageHubSettings> {
  const res = await send(withBase('/v1/settings/image-hub')!, {
    credentials: 'include',
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as ImageHubSettings
}

export async function updateImageHubSettings(payload: ImageHubSettings): Promise<ImageHubSettings> {
  const res = await send(withBase('/v1/settings/image-hub')!, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as ImageHubSettings
}

export type UpdateCheck = {
  enabled: boolean
  /** Only if it is newer than this server. */
  version: string | null
  url: string | null
}

export const fetchUpdateCheck = () => request<UpdateCheck>('/v1/settings/updates')

export const changeUpdateCheck = (enabled: boolean) =>
  request<UpdateCheck>('/v1/settings/updates', {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
