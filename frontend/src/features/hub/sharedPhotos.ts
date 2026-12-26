import { callNative, hasPlugin } from '../../shared/native'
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
