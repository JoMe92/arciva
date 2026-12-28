/** Keys that follow each other faster than this only pass the photos between them. */
const PASSING_MS = 250
/** How long the last one of them has to stay before its large files are loaded. */
const STAY_MS = 150

let last: { id: string; at: number; from: number } | null = null

/**
 * How many milliseconds the large files and the details of a photo have to wait. 0 for the first
 * key, so that a single one is as fast as ever. Everybody who asks about a photo gets the same end.
 */
export function pauseFor(photoId: string): number {
  // Unlike the time of day, it never goes back. Otherwise a photo would wait for as long.
  const now = performance.now()
  if (last?.id !== photoId) {
    const passing = last !== null && now - last.at < PASSING_MS
    last = { id: photoId, at: now, from: passing ? now + STAY_MS : now }
  }
  return Math.max(0, last.from - now)
}

/** Ends after the pause, or fails once `signal` says that the photo has been left. */
export function waitFor(photoId: string, signal: AbortSignal): Promise<void> {
  const pause = pauseFor(photoId)
  if (!pause) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, pause)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}

/** Large files that are here already, so that nobody has to wait for them. */
const loaded = new Set<string>()
export const isLoaded = (src: string) => loaded.has(src)
export const noteLoaded = (src: string) => void loaded.add(src)

/** Loads a file ahead. The function that it returns ends that, unless it is done. */
export function loadAhead(src: string): () => void {
  const image = new Image()
  image.onload = () => noteLoaded(src)
  image.src = src
  return () => {
    if (!image.complete) image.src = ''
  }
}
