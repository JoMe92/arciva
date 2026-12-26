import {
  FIRST_PHOTOS,
  listProjectAssets,
  projectAssetsPath,
  type AssetListItem,
  type PhotoOrder,
} from './api/assets'
import { me } from './api/auth'
import { editImagePath } from './api/editImages'
import { tableContentPath } from './api/lookupTables'
import { developmentOfEdits, profilePreviewPath } from './api/profiles'
import { callNative, isNative } from './native'
import { isRawFile } from './photoFiles'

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
/** Those of these addresses that the phone can answer without the server. */
export const keptOf = async (paths: string[]) =>
  (await call<{ here: string[] }>('has', { paths })).here
export const forgetProject = (project: string) => call<OfflineStatus>('forget', { project })

/** The answers from now on belong to this account. */
export async function keepFor(account: string) {
  if (!isNative()) return
  await call('use', { account }).catch(console.error)
  // The app keeps this answer. Without it, the next start without a connection shows the login.
  void me().catch(() => undefined)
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

/** The preview of a RAW photo with its camera profile and calibration, and the lookup table. */
function editFiles({ original_filename, preview_url, metadata_state }: AssetListItem) {
  const edits = metadata_state?.edits?.quick_fix as { lut?: { externalId?: string } } | null
  const table = edits?.lut?.externalId
  return [
    isRawFile(original_filename ?? '')
      ? profilePreviewPath(preview_url, developmentOfEdits(edits))
      : null,
    table ? tableContentPath(table) : null,
  ]
}

/** All files with which a project can be shown and edited. Photos may share a lookup table. */
export const picturesOf = (items: AssetListItem[]) => [
  ...new Set(
    items.flatMap((item) => [
      ...[
        item.thumb_url,
        item.medium_url,
        item.grid_url,
        item.preview_url,
        ...editFiles(item),
      ].filter((url): url is string => Boolean(url)),
      ...[...editImages(item.metadata_state?.edits)].map((name) => editImagePath(item.id, name)),
    ])
  ),
]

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
/** The app may answer from the phone a moment before it says that the connection is gone. */
const NOTICED_MS = 5_000
let connected = true
let lostAt = Infinity
const listeners = new Set<() => void>()

if (typeof window !== 'undefined')
  window.addEventListener(CONNECTION, (event) => {
    connected = (event as Event & { connected?: boolean }).connected !== false
    if (!connected) lostAt = Date.now()
    listeners.forEach((listener) => listener())
  })

export const isConnected = () => connected
/** Whether what was loaded at this time may come from the phone. */
export const mayBeKept = (loadedAt: number) => loadedAt > lostAt - NOTICED_MS
export const subscribeConnection = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
