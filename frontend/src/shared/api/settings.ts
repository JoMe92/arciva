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

export type UpdateCheck = {
  enabled: boolean
  /** Only if it is newer than this server. */
  version: string | null
  url: string | null
}

export const UPDATE_CHECK_KEY = ['update-check']

export const fetchUpdateCheck = () => request<UpdateCheck>('/v1/settings/updates')

export const changeUpdateCheck = (enabled: boolean) =>
  request<UpdateCheck>('/v1/settings/updates', {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })

/** What the owner of the server should decide or know, once. */
export type OwnerQuestions = {
  /** Nobody has said yet whether the server may look for new versions. */
  updates: boolean
  /** With photos or the database, and other people of the computer can open them. */
  open_folders: string[]
}

export const OWNER_QUESTIONS_KEY = ['owner-questions']

export const fetchOwnerQuestions = () => request<OwnerQuestions>('/v1/settings/questions')
