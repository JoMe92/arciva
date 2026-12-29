import { callNative, hasPlugin } from '../../shared/native'
import { linkAssetsToProject } from '../../shared/api/assets'
import { fromServer } from '../../shared/i18n'
import { lookAtGallery, putIntoPhoneProject, setRemoved } from '../../shared/library'
import { loadFile } from '../../shared/api/files'

/** The same name as in `public/share-target.js`. */
const CACHE_NAME = 'arciva-shared'

export type SharedPhoto = { key: string; file: File }
/** `missing` cannot be read now, and `lost` were not kept, which is only said once. */
export type SharedPhotos = { photos: SharedPhoto[]; missing: number; lost: number }

/** In the app for phones, there is no service worker, and the app itself keeps them. */
const inApp = () => hasPlugin('ArcivaShare')
const callApp = <T>(method: string, options?: object) =>
  callNative<T>('ArcivaShare', method, options)

/** Tells about photos that arrive in the app. Returns how to stop. */
export function onNewSharedPhotos(tell: () => void): () => void {
  if (!inApp()) return () => {}
  const ask = () =>
    void callApp<{ hasNew: boolean }>('hasNew').then(
      ({ hasNew }) => hasNew && tell(),
      () => {}
    )
  // Those that have started the app were there before this page.
  ask()
  window.addEventListener('arciva:shared', ask)
  return () => window.removeEventListener('arciva:shared', ask)
}

async function loadFromApp(): Promise<SharedPhotos> {
  type Waiting = { key: string; name: string; type: string }
  const { photos, failed } = await callApp<{ photos: Waiting[]; failed: number }>('photos')
  const loaded: SharedPhoto[] = []
  // One after another, because some phones have little memory.
  for (const { key, name, type } of photos) {
    const response = await loadFile(`/_phone/shared/${key}`)
    if (response.ok) loaded.push({ key, file: new File([await response.blob()], name, { type }) })
  }
  return { photos: loaded, missing: photos.length - loaded.length, lost: failed }
}

/**
 * In a browser, the service worker keeps them, and writes down whose they are: those of the
 * account that was known at that moment. Nobody else gets them, also if the login only expired.
 */
const NOTE = '/shared-photos-owner'
/** Nobody was logged in. They are for whoever logs in next. No account has this name. */
const NEXT = 'next'
/** The same as in the app. Nobody has come back for these. */
const KEPT_MS = 7 * 24 * 60 * 60 * 1000

let account: string | null = null
/** One after another, so that a logout does not overtake a login. */
let order: Promise<unknown> = Promise.resolve()
const inOrder = <T>(step: () => Promise<T>): Promise<T> => {
  const done = order.then(step)
  order = done.catch(() => undefined)
  return done
}

const inBrowser = () => !inApp() && 'caches' in window
const noteCache = () => caches.open(`${CACHE_NAME}-owner`)
const readNote = async () => (await (await noteCache()).match(NOTE))?.text()
const writeNote = async (owner: string) => (await noteCache()).put(NOTE, new Response(owner))

/** What waits, oldest first. */
async function entriesOf() {
  const cache = await caches.open(CACHE_NAME)
  const urls = (await cache.keys()).map(({ url }) => url).sort()
  const entries = await Promise.all(
    urls.map(async (url) => {
      const response = await cache.match(url)
      return response && { url, response, owner: response.headers.get('X-Owner') }
    })
  )
  return { cache, entries: entries.filter((entry) => entry !== undefined) }
}

/** Gives what was shared before the login to this account. */
async function adopt(owner: string) {
  const { cache, entries } = await entriesOf()
  // One after another, because some phones have little memory.
  for (const { url, response } of entries.filter((entry) => entry.owner === NEXT)) {
    const headers = new Headers(response.headers)
    headers.set('X-Owner', owner)
    await cache.put(url, new Response(await response.blob(), { headers }))
  }
}

async function forgetOld() {
  const { cache, entries } = await entriesOf()
  for (const { url } of entries) {
    const sharedAt = Number(/(\d+)-\d+$/.exec(url)?.[1])
    if (sharedAt < Date.now() - KEPT_MS) await cache.delete(url)
  }
}

/** Who is logged in now. After a login that expired, what is shared still belongs to that account. */
export function setSharedOwner(userId: string | null) {
  if (!inBrowser()) return
  account = userId
  void inOrder(async () => {
    await forgetOld()
    if (userId) {
      await writeNote(userId)
      await adopt(userId)
    } else if (!(await readNote())) await writeNote(NEXT)
  }).catch(console.error)
}

const NOTHING: SharedPhotos = { photos: [], missing: 0, lost: 0 }

/** Photos that other apps shared and that are not imported yet, oldest first. */
export async function loadSharedPhotos(): Promise<SharedPhotos> {
  if (inApp()) return loadFromApp()
  if (!inBrowser()) return NOTHING
  return inOrder(async () => {
    const owner = account
    // Another tab may have another account by now.
    if (!owner || (await readNote()) !== owner) return NOTHING
    // Shared just before the login was noted.
    await adopt(owner)
    const { cache, entries } = await entriesOf()
    const mine = entries.filter((entry) => entry.owner === owner)
    const photos = await Promise.all(
      mine.map(async ({ url, response }) => {
        const blob = await response.blob()
        const name = decodeURIComponent(response.headers.get('X-File-Name') ?? 'photo.jpg')
        const type = response.headers.get('Content-Type') ?? blob.type
        return { key: url, file: new File([blob], name, { type }) }
      })
    )
    // An earlier version did not write down whose they are. The user hears that they are gone.
    const ofNobody = entries.filter((entry) => !entry.owner)
    await Promise.all(ofNobody.map(({ url }) => cache.delete(url)))
    return { photos, missing: 0, lost: ofNobody.length }
  })
}

/**
 * Without a server: puts the photos into the gallery of this phone, unless they are there already,
 * and into the project. Returns those that did not work, with the reason of the first one.
 */
export async function keepSharedPhotos(
  photos: SharedPhoto[],
  projectId: string | undefined,
  onProgress: (done: number) => void
): Promise<{ failed: Set<string>; reason: string | null }> {
  const failed = new Set<string>()
  let reason: string | null = null
  const files: { key: string; file: object }[] = []
  for (const [index, { key }] of photos.entries()) {
    try {
      files.push({ key, file: await callApp<object>('save', { key }) })
    } catch (error) {
      failed.add(key)
      reason ??= error instanceof Error ? fromServer(error.message) : null
    }
    onProgress(index + 1)
  }
  if (!files.length) return { failed, reason }
  const { photos: found } = await callApp<{ photos: (string | null)[] }>('add', {
    files: files.map(({ file }) => file),
  })
  const ids = found.filter((id) => id !== null)
  if (ids.length) {
    // Whoever shares one that was removed from Arciva before wants it back.
    await setRemoved(ids, false)
    if (projectId) await linkAssetsToProject(projectId, { assetIds: ids })
    else await putIntoPhoneProject(ids)
  }
  // They are in the library already. With many photos on the phone, this look takes a minute.
  void lookAtGallery().catch(console.warn)
  files.forEach(({ key }, index) => {
    if (!found[index]) failed.add(key)
  })
  return { failed, reason }
}

/** Without keys, all that this account could see, or would see after the next login. */
export async function forgetSharedPhotos(keys?: string[]) {
  if (inApp()) return callApp<void>('forget', keys ? { keys } : {})
  if (!inBrowser()) return
  const mine = account
  if (!keys) account = null
  await inOrder(async () => {
    const { cache, entries } = await entriesOf()
    if (keys) {
      await Promise.all(keys.map((key) => cache.delete(key)))
      return
    }
    const known = mine ?? (await readNote())
    // First, so that a photo that is shared meanwhile is not for the account that leaves.
    await writeNote(NEXT)
    await Promise.all(
      entries
        .filter(({ owner }) => !owner || owner === NEXT || owner === known)
        .map(({ url }) => cache.delete(url))
    )
  })
}
