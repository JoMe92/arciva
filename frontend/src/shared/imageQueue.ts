/**
 * How the server is reached, once it has answered. The page itself does not tell, because
 * the service worker or the app may have it.
 */
let protocol = ''
if (typeof PerformanceObserver !== 'undefined')
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceResourceTiming[])
      if (entry.initiatorType !== 'link' && entry.nextHopProtocol) protocol = entry.nextHopProtocol
  }).observe({ type: 'resource', buffered: true })

/**
 * Browsers open six connections to a server that speaks HTTP/1.1, as Arciva does itself.
 * Two more images wait in the browser, so that no connection idles until the next frame.
 * Behind a proxy with a newer protocol, more images on their way hide the distance.
 */
const mostAtOnce = () => (protocol === 'http/1.1' ? 8 : 24)

/** Only for images whose events are lost. They must not hold up all others for ever. */
const LOST_MS = 30_000

const waiting = new Map<HTMLImageElement, () => void>()
let loading = 0
let planned = false

/** How far an image is from the screen, in pixels. */
function distance(image: HTMLImageElement) {
  const { top, bottom, left, right } = image.getBoundingClientRect()
  return Math.max(0, top - window.innerHeight, -bottom, left - window.innerWidth, -right)
}

function begin(image: HTMLImageElement) {
  const start = waiting.get(image)
  waiting.delete(image)
  loading += 1
  let ended = false
  const end = () => {
    if (ended) return
    ended = true
    clearTimeout(timer)
    loading -= 1
    // Measuring the distances after each image would calculate the layout again each time.
    if (planned || !waiting.size) return
    planned = true
    requestAnimationFrame(() => {
      planned = false
      loadNext()
    })
  }
  const timer = setTimeout(end, LOST_MS)
  // They also come when the tile is gone: what the server has begun ends up in the cache.
  image.addEventListener('load', end, { once: true })
  image.addEventListener('error', end, { once: true })
  start?.()
}

/** Begins with the images on the screen, wherever it is by now, then with those near it. */
export function loadNext() {
  const free = mostAtOnce() - loading
  if (free <= 0 || !waiting.size) return
  const nearest = [...waiting.keys()]
    .map((image) => ({ image, far: distance(image) }))
    .sort((one, other) => one.far - other.far)
  for (const { image } of nearest.slice(0, free)) begin(image)
}

/**
 * Calls `start` when it is the turn of this image, after the next `loadNext`. The browser
 * itself would load in the order of the requests, also for tiles that are long gone.
 */
export function queueImage(image: HTMLImageElement, start: () => void): () => void {
  waiting.set(image, start)
  return () => void waiting.delete(image)
}

/** For tests, where no image ever arrives. */
export function forgetImages() {
  waiting.clear()
  loading = 0
}
