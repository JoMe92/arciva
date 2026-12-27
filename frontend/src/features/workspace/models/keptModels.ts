/** The cache of the browser may be too small for such files. */
export const MODELS = 'arciva-models'

/** Whether all of these are on this device already. */
export async function hasModels(urls: string[]): Promise<boolean> {
  try {
    const cache = await caches.open(MODELS)
    return (await Promise.all(urls.map((url) => cache.match(url)))).every(Boolean)
  } catch {
    return false
  }
}
