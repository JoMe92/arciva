import { callNative, hasPlugin } from '../../shared/native'
import { linkAssetsToProject } from '../../shared/api/assets'
import { fromServer } from '../../shared/i18n'
import { lookAtGallery, putIntoPhoneProject, setRemoved } from '../../shared/library'
import { loadFile } from '../../shared/api/files'

/** The same name as in `public/share-target.js`. */
const CACHE_NAME = 'arciva-shared'

export type SharedPhoto = { key: string; file: File }
/** `missing` could not be read. */
export type SharedPhotos = { photos: SharedPhoto[]; missing: number }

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
  return { photos: loaded, missing: failed + photos.length - loaded.length }
}

/** Photos that other apps shared and that are not imported yet, oldest first. */
export async function loadSharedPhotos(): Promise<SharedPhotos> {
  if (inApp()) return loadFromApp()
  if (!('caches' in window)) return { photos: [], missing: 0 }
  const cache = await caches.open(CACHE_NAME)
  const requests = [...(await cache.keys())].sort((a, b) => a.url.localeCompare(b.url))
  const photos = await Promise.all(
    requests.map(async ({ url }) => {
      const response = await cache.match(url)
      if (!response) return null
      const blob = await response.blob()
      const name = decodeURIComponent(response.headers.get('X-File-Name') ?? 'photo.jpg')
      const type = response.headers.get('Content-Type') ?? blob.type
      return { key: url, file: new File([blob], name, { type }) }
    })
  )
  return { photos: photos.filter((photo) => photo !== null), missing: 0 }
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
  await lookAtGallery()
  files.forEach(({ key }, index) => {
    if (!found[index]) failed.add(key)
  })
  return { failed, reason }
}

/** Without keys, all of them. */
export async function forgetSharedPhotos(keys?: string[]) {
  if (inApp()) return callApp<void>('forget', keys ? { keys } : {})
  if (!('caches' in window)) return
  if (!keys) {
    await caches.delete(CACHE_NAME)
    return
  }
  const cache = await caches.open(CACHE_NAME)
  await Promise.all(keys.map((key) => cache.delete(key)))
}
