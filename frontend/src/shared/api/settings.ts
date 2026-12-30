import { version as appVersion } from '../../../package.json'
import { windowKey } from '../windowKey'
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
  target?: 'windows' | 'linux' | 'desktop' | 'server'
  size?: number | null
  failed?: boolean
  pending?: boolean
}

export const UPDATE_CHECK_KEY = ['update-check']

export const fetchUpdateCheck = () => request<UpdateCheck>('/v1/settings/updates')

export const checkNow = () => request<UpdateCheck>('/v1/settings/updates/check', { method: 'POST' })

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

export const ANDROID_UPDATE_KEY = ['android-update']

/** The app brings its own interface, which can be older than the server. */
export async function fetchAndroidUpdate() {
  const available = await request<{ version: string } | null>('/v1/settings/updates/android')
  if (!available || !/^[0-9]{1,6}(\.[0-9]{1,6}){2}$/.test(available.version)) return null
  const installed = appVersion.split('.').map(Number)
  const next = available.version.split('.').map(Number)
  const difference = next.findIndex((part, index) => part !== installed[index])
  return difference !== -1 && next[difference] > installed[difference] ? available.version : null
}

const windowHeaders = () => ({ 'X-Arciva-Window': windowKey() })

export const downloadUpdate = (version: string, signal: AbortSignal) =>
  request<void>('/v1/settings/updates/download', {
    method: 'POST',
    headers: windowHeaders(),
    body: JSON.stringify({ version }),
    signal,
  })

export const downloadProgress = () =>
  request<number>('/v1/settings/updates/progress', { headers: windowHeaders() })

export const installUpdate = (version: string) =>
  request<void>('/v1/settings/updates/install', {
    method: 'POST',
    headers: windowHeaders(),
    body: JSON.stringify({ version }),
  })
