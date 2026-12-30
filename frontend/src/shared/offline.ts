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
  /** The rest is loaded once the network costs nothing. */
  waits?: boolean
  /** Only its small pictures, to look at. */
  small?: boolean
}
export type OfflineStatus = {
  connected: boolean
  projects: KeptProject[]
  /** Missing in an app that does not know about mobile data. */
  data?: MobileDataStatus
}

/** What may cross a network that costs money. See `contract.md` of the change `phone-photos`. */
export type MobileDataChoice = 'nothing' | 'lists' | 'pictures' | 'everything'
export type MobileDataReason =
  | 'metered'
  | 'saver'
  | 'month'
  | 'choice'
  | 'no-connection'
  /** Nobody knows whether it still fits into the month, or what the network is like. */
  | 'unknown'
export type MobileDataStatus = {
  network: 'free' | 'metered' | 'none'
  /** Whether Android restricts the data of apps in the background. */
  saver: boolean
  choice: MobileDataChoice
  limitBytes: number
  /** `saving` lets lists and changes through, and holds pictures back. */
  state: 'full' | 'saving' | 'none'
  reason: MobileDataReason | null
  /** Bytes of this month. */
  used: { total: number; pictures: number; uploads: number }
  /** Mobile data is allowed for a while: until this time, or while this project is open. */
  allowed: { until: number | null; project: string | null } | null
}

const call = <T = void>(method: string, options: object = {}) =>
  callNative<T>('ArcivaOffline', method, options)

export const OFFLINE_KEY = ['offline']
export const fetchOffline = () => call<OfflineStatus>('status')
/** As the app keeps it, without the address of the server. */
export const pathOf = (url: string) => url.slice(Math.max(0, url.indexOf('/v1/')))
/** Pictures that the app makes from the photos of the phone. With a server, its address is before the path. */
export const isOfPhone = (url: string) => url.includes('/_phone/')
/** Those of these paths that the phone can answer without the server. */
export const keptOf = async (paths: string[]) =>
  (await call<{ here: string[] }>('has', { paths })).here
export const forgetProject = (project: string) => call<OfflineStatus>('forget', { project })

export const setMobileData = (choice: MobileDataChoice, limitBytes?: number) =>
  call<OfflineStatus>('setData', { choice, limitBytes })
/** Without a time and a project, no longer. */
export const allowMobileData = (allowed: { minutes?: number; project?: string }) =>
  call<OfflineStatus>('allow', allowed)
export const mayLoad = (bytes: number | null) =>
  call<{ allowed: boolean; reason: MobileDataReason | null }>('may', { bytes })
/** The photos whose smallest picture is on this phone, and how many each project has of them. */
export const fetchPhotosHere = () =>
  call<{ ids: string[]; projects: Record<string, number> }>('photos')
/**
 * Loads pictures because the user asks for them, also with mobile data. `skipped` were left out,
 * because the amount of the month was reached on the way, or, if `full`, because the phone has no
 * space to keep them.
 */
export const loadPictures = (paths: string[]) =>
  call<{ loaded: number; failed: number; skipped: number; full?: boolean }>('load', { paths })
/**
 * The user has said yes to one action, so the app lets these addresses out. One with `/` at the end
 * stands for everything below it. With `once`, it is over after the next download.
 */
export const permitPaths = (paths: string[], once: boolean) =>
  call<{ id: string }>('permit', { paths, once })
export const endPermit = (id: string) => call('release', { id })

/** The answers from now on belong to this account. */
export async function keepFor(account: string) {
  if (!isNative()) return
  await call('use', { account }).catch(console.error)
  // The app keeps this answer. Without it, the next start without a connection shows the login.
  void me().catch(() => undefined)
}
/**
 * Before anything else of a logout. If the app ends before the logout has, its next start shows
 * nothing of the account. An app that is older than the interface does not know this.
 */
export async function beginLogout() {
  if (isNative()) await call('leaving', { value: true }).catch(() => undefined)
}
/** The server did not end the login, so the account stays. */
export async function cancelLogout() {
  if (isNative()) await call('leaving', { value: false }).catch(() => undefined)
}
/** Whether the app has ended in the middle of a logout, and the login may still be valid. */
export const isLogoutUnfinished = () =>
  isNative()
    ? call<{ leaving: boolean }>('leaving').then(
        ({ leaving }) => leaving === true,
        () => false
      )
    : Promise.resolve(false)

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

type WithTable = { lut?: { externalId?: string } | null }

/** The preview of a RAW photo with its camera profile and calibration, and the lookup tables. */
function editFiles({ original_filename, preview_url, metadata_state }: AssetListItem) {
  const edits = metadata_state?.edits?.quick_fix as
    (WithTable & { look?: { adjustments?: WithTable } | null }) | null
  const tables = [edits?.lut?.externalId, edits?.look?.adjustments?.lut?.externalId]
  return [
    isRawFile(original_filename ?? '')
      ? profilePreviewPath(preview_url, developmentOfEdits(edits))
      : null,
    ...tables.map((table) => (table ? tableContentPath(table) : null)),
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

/** Enough to look through a project, at about a thirteenth of the size. */
export const smallPicturesOf = (items: AssetListItem[]) =>
  items.flatMap(({ thumb_url, medium_url }) =>
    [thumb_url, medium_url].filter((url): url is string => Boolean(url))
  )

/** Loads a project onto the phone, or what is new in it. */
export async function keepProject(
  project: string,
  order: PhotoOrder,
  small = false
): Promise<OfflineStatus> {
  const items = await listProjectAssets(project, order)
  return call<OfflineStatus>('keep', {
    project,
    lists: [
      '/v1/projects',
      `/v1/projects/${project}`,
      projectAssetsPath(project, order, FIRST_PHOTOS),
      projectAssetsPath(project, order),
    ],
    pictures: small ? smallPicturesOf(items) : picturesOf(items),
    small,
  })
}

const CONNECTION = 'arciva:connection'
/** The app may answer from the phone a moment before it says that the connection is gone. */
const NOTICED_MS = 5_000
let connected = true
let lostAt = Infinity
const listeners = new Set<() => void>()

let heard = 0

function noteConnection(now: boolean, since: number) {
  if (now === connected) return
  connected = now
  if (!now) lostAt = since
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined')
  window.addEventListener(CONNECTION, (event) => {
    heard += 1
    noteConnection((event as Event & { connected?: boolean }).connected !== false, Date.now())
  })

/**
 * The app only tells about changes. It cannot reach a page that is still loading, and one that
 * opens later hears nothing of a connection that is gone already. So each page asks once.
 */
export async function lookAtConnection(): Promise<OfflineStatus> {
  const before = heard
  const status = await fetchOffline()
  // What was heard meanwhile is newer. Nobody knows since when it is gone.
  if (heard === before) noteConnection(status.connected !== false, -Infinity)
  return status
}

export const isConnected = () => connected
/** Whether what was loaded at this time may come from the phone. */
export const mayBeKept = (loadedAt: number) => loadedAt > lostAt - NOTICED_MS
export const subscribeConnection = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
