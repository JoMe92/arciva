/** The same name as in `public/share-target.js`. */
const CACHE_NAME = 'arciva-shared'

export type SharedPhoto = { key: string; file: File }

/** Photos that other apps shared and that are not imported yet, oldest first. */
export async function loadSharedPhotos(): Promise<SharedPhoto[]> {
  if (!('caches' in window)) return []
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
  return photos.filter((photo) => photo !== null)
}

/** Without keys, all of them. */
export async function forgetSharedPhotos(keys?: string[]) {
  if (!('caches' in window)) return
  if (!keys) {
    await caches.delete(CACHE_NAME)
    return
  }
  const cache = await caches.open(CACHE_NAME)
  await Promise.all(keys.map((key) => cache.delete(key)))
}
