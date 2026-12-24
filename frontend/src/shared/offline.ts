import {
  FIRST_PHOTOS,
  listProjectAssets,
  projectAssetsPath,
  type AssetListItem,
  type PhotoOrder,
} from './api/assets'
import { callNative, isNative } from './native'

/**
 * What the app for phones keeps of the server. It answers with the last known state by itself
 * while there is no connection, see `OfflineServer.kt`. A browser has nothing of this.
 */

export type KeptProject = {
  id: string
  pictures: number
  /** Of them, so many are on this phone. */
  here: number
  running: boolean
}
export type OfflineStatus = { connected: boolean; projects: KeptProject[] }

const call = <T = void>(method: string, options: object = {}) =>
  callNative<T>('ArcivaOffline', method, options)

export const OFFLINE_KEY = ['offline']
export const fetchOffline = () => call<OfflineStatus>('status')
export const forgetProject = (project: string) => call<OfflineStatus>('forget', { project })

/** The answers from now on belong to this account. */
export async function keepFor(account: string) {
  if (isNative()) await call('use', { account }).catch(console.error)
}
/** After the logout, nothing of the account stays on this phone. */
export async function forgetAccount() {
  if (isNative()) await call('clear').catch(console.error)
}

/** Later answers without a connection should know what was just saved. */
export async function refreshProject(project: string) {
  if (isNative()) await call('refresh', { prefix: `/v1/projects/${project}` }).catch(console.error)
}

/** Masks and patches of the edits, which are files of their own. */
export function editImages(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((part) => editImages(part, found))
  else if (value && typeof value === 'object')
    for (const [key, part] of Object.entries(value)) {
      if (key === 'image' && typeof part === 'string') found.add(part)
      else editImages(part, found)
    }
  return found
}

/** All pictures with which a project can be shown and edited. */
export const picturesOf = (items: AssetListItem[]) =>
  items.flatMap((item) => [
    ...[item.thumb_url, item.medium_url, item.grid_url, item.preview_url].filter(
      (url): url is string => Boolean(url)
    ),
    ...[...editImages(item.metadata_state?.edits)].map(
      (name) => `/v1/assets/${item.id}/edit-images/${name}`
    ),
  ])

/** Loads a project onto the phone, or what is new in it. */
export async function keepProject(project: string, order: PhotoOrder): Promise<OfflineStatus> {
  const items = await listProjectAssets(project, order)
  return call<OfflineStatus>('keep', {
    project,
    lists: [
      '/v1/projects',
      `/v1/projects/${project}`,
      projectAssetsPath(project, order, FIRST_PHOTOS),
      projectAssetsPath(project, order),
    ],
    pictures: picturesOf(items),
  })
}

const CONNECTION = 'arciva:connection'
let connected = true
const listeners = new Set<() => void>()

if (typeof window !== 'undefined')
  window.addEventListener(CONNECTION, (event) => {
    connected = (event as Event & { connected?: boolean }).connected !== false
    listeners.forEach((listener) => listener())
  })

export const isConnected = () => connected
export const subscribeConnection = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
