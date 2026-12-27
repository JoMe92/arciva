import { requireBase } from '../../shared/api/base'
import { permission } from '../../shared/mobileData'
import { FILM_SECONDS } from './document'

const WAIT_MS = 8000

export const videoUrl = (assetId: string) => requireBase(`/v1/assets/${assetId}/video`)

/** How long a video is, or null if the browser does not know its format. */
function lengthOf(assetId: string): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const finish = (seconds: number | null) => {
      clearTimeout(timer)
      video.onloadedmetadata = video.onerror = null
      video.removeAttribute('src')
      video.load()
      resolve(seconds)
    }
    const timer = setTimeout(() => finish(null), WAIT_MS)
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null)
    video.onerror = () => finish(null)
    video.preload = 'metadata'
    video.src = videoUrl(assetId)
  })
}

/** How long the pages of these videos are shown, as far as it is known. */
export async function pageSeconds(assetIds: string[]): Promise<Record<string, number>> {
  const [least, most] = FILM_SECONDS
  const found: Record<string, number> = {}
  if (!assetIds.length) return found
  // Only a part of each video, but nobody knows how much. Without it, they have the usual length.
  const allowed = await permission(null, assetIds.map(videoUrl))
  if (!allowed) return found
  // Not all at once: each needs a connection of its own.
  for (let first = 0; first < assetIds.length; first += 4) {
    const some = assetIds.slice(first, first + 4)
    const lengths = await Promise.all(some.map(lengthOf))
    lengths.forEach((seconds, index) => {
      if (seconds)
        found[some[index]] = Math.min(most, Math.max(least, Math.floor(seconds * 10) / 10))
    })
  }
  allowed.end()
  return found
}
