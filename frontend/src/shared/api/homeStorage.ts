import { request } from './request'

export type StorageState =
  'unconfirmed' | 'connected' | 'away' | 'drive_gone' | 'taken_over' | 'full' | 'stopped'

/** A computer or NAS at another place that keeps the originals. */
export type StorageAgent = {
  id: string
  name: string
  /** Others only have copies. */
  is_main: boolean
  state: StorageState
  /** Only until somebody has compared them. */
  words: string | null
  system: string | null
  version: string | null
  ip_address: string | null
  last_seen_at: string | null
  stored: number
  stored_bytes: number
  /** Originals that this server does not have any more. */
  only_there: number
  waiting: number
  free_bytes: number | null
  total_bytes: number | null
  /** Set at home. They can only be looked at here. */
  limits: { read_bytes_a_day: number; aside_a_day: number; reserve_bytes: number } | null
  /** Deleted photos that wait until somebody at home agrees. */
  must_agree: number
  last_backup_at: string | null
  problems: { asset_id: string; name: string; problem: 'missing' | 'damaged' }[]
}

export type HomeStorage = {
  only_at_home: boolean
  server_nearly_full: boolean
  agents: StorageAgent[]
}

/** What everybody may know: which of their own photos are not at home yet. */
export type HomeWaiting = {
  connected: boolean
  there: boolean
  last_seen_at: string | null
  asset_ids: string[]
}

export const HOME_KEY = ['home-storage']
export const HOME_WAITING_KEY = ['home-waiting']

const send = <T>(path: string, method: string, body?: unknown) =>
  request<T>(`/v1/home-storage${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

export const fetchHomeStorage = () => request<HomeStorage>('/v1/home-storage')
export const fetchHomeWaiting = () => request<HomeWaiting>('/v1/home-storage/waiting')
export const createStorageCode = (own_password: string, replaces?: string) =>
  send<{ code: string; expires_at: string }>('/code', 'POST', { own_password, replaces })
export const keepOnlyAtHome = (only_at_home: boolean) =>
  send<{ only_at_home: boolean }>('/settings', 'PUT', { only_at_home })
export const confirmStorage = (id: string) => send<void>(`/${id}/confirm`, 'POST')
export const renameStorage = (id: string, name: string) => send<void>(`/${id}`, 'PATCH', { name })
export const checkStorage = (id: string) => send<void>(`/${id}/check`, 'POST')
export const removeStorage = (id: string) => send<void>(`/${id}`, 'DELETE')
