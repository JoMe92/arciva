import type { ContextType } from 'react'
import type { PassingContext } from './hooks/useFastScroll'
import { connection, limitedConnection } from './imageConnection'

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

type Grid = ContextType<typeof PassingContext>

type Tile = { grid: Grid; start: () => void }
type Decode = Tile & { pixels: number }
const waiting = new Map<HTMLImageElement, Tile>()
const transfers = new Map<HTMLImageElement, () => void>()
const ready = new Map<HTMLImageElement, Decode>()
const decoding = new Map<HTMLImageElement, () => void>()
const previews = new Set<HTMLImageElement>()
let pixels = 0
let reserve = 0
let frame: number | undefined
let changed = false

/** In addition to the browser's own caches. Allow 8 or 32 MiB of RGBA in decode at once. */
function pixelBudget() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  const small = memory ? memory <= 4 : navigator.hardwareConcurrency <= 4
  return (small ? 2 : 8) * 1024 * 1024
}

export function planImages() {
  if (frame !== undefined || !(waiting.size || ready.size)) return
  frame = requestAnimationFrame(() => {
    frame = undefined
    changed = true
    loadNext()
  })
}

// A tile in the reserve can become visible without any new tiles being mounted.
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', planImages)
  window.addEventListener('scroll', planImages, { capture: true, passive: true })
  window.addEventListener('resize', planImages)
  connection()?.addEventListener?.('change', planImages)
}

/** The grid can stay mounted under the viewer. Give the open photo the next connection. */
export function preferPreview(image: HTMLImageElement | null) {
  if (!image || image.complete) return
  previews.add(image)
  const end = () => {
    clearTimeout(timer)
    image.removeEventListener('load', end)
    image.removeEventListener('error', end)
    if (previews.delete(image)) planImages()
  }
  const timer = setTimeout(end, LOST_MS)
  image.addEventListener('load', end)
  image.addEventListener('error', end)
  return () => {
    end()
    releaseImage(image)
  }
}

/** Read all bounds before starting any request. A grid can be smaller than the window. */
function nearest<T extends Tile>(queue: Map<HTMLImageElement, T>) {
  const bounds = new Map<HTMLElement, DOMRect>()
  return [...queue]
    .map(([image, tile]) => {
      const { grid } = tile
      const node = grid?.scroller
      if (node && !bounds.has(node)) bounds.set(node, node.getBoundingClientRect())
      const box = node && bounds.get(node)
      const { top, bottom, left, right } = image.getBoundingClientRect()
      const above = Math.max(0, box?.height ? box.top : 0) - bottom
      const below =
        top - Math.min(window.innerHeight, box?.height ? box.bottom : window.innerHeight)
      const far = Math.max(0, above, below, left - window.innerWidth, -right)
      const behind = grid && (grid.direction < 0 ? below : above) > 0
      return { image, tile, far, rank: far + (behind ? window.innerHeight : 0) }
    })
    .sort((a, b) => a.rank - b.rank)
}

function begin(image: HTMLImageElement, tile: Tile, ahead: boolean) {
  waiting.delete(image)
  tile.grid?.waiting.delete(planImages)
  if (ahead) reserve++
  const end = () => {
    clearTimeout(timer)
    image.removeEventListener('load', end)
    image.removeEventListener('error', end)
    transfers.delete(image)
    if (ahead) reserve--
    planImages()
  }
  const timer = setTimeout(end, LOST_MS)
  transfers.set(image, end)
  image.addEventListener('load', end)
  image.addEventListener('error', end)
  image.fetchPriority = ahead ? 'low' : 'auto'
  tile.start()
}

/** naturalWidth is corrected for density with srcset. Recover the selected file width. */
function filePixels(image: HTMLImageElement) {
  const { naturalWidth, naturalHeight, currentSrc } = image
  if (!naturalWidth || !naturalHeight) return 256 * 256
  let width = naturalWidth
  for (const entry of image.srcset.split(', ')) {
    const split = entry.lastIndexOf(' ')
    if (split < 0 || !entry.endsWith('w')) continue
    // The API base can be relative. currentSrc always includes the origin.
    const src = entry.slice(0, split)
    if (src === currentSrc || new URL(src, image.baseURI).href === currentSrc) {
      width = parseInt(entry.slice(split + 1), 10) || naturalWidth
      break
    }
  }
  return Math.ceil((width * width * naturalHeight) / naturalWidth)
}

function decode(image: HTMLImageElement, job: Decode) {
  ready.delete(image)
  pixels += job.pixels
  const end = () => {
    if (decoding.get(image) !== end) return
    clearTimeout(timer)
    decoding.delete(image)
    pixels -= job.pixels
    planImages()
  }
  const show = () => {
    if (decoding.get(image) === end) job.start()
    end()
  }
  const timer = setTimeout(show, LOST_MS)
  decoding.set(image, end)
  // Older WebViews can paint a loaded file without supporting decode().
  if (image.decode) image.decode().then(show, show)
  else show()
}

export function decodeImage(image: HTMLImageElement, grid: Grid, show: () => void) {
  // A change of srcset or display density may supersede a decode on the same element.
  decoding.get(image)?.()
  ready.delete(image)
  const job = { pixels: filePixels(image), grid, start: show }
  if (!document.hidden && !ready.size && (!pixels || pixels + job.pixels <= pixelBudget()))
    decode(image, job)
  else {
    ready.set(image, job)
    planImages()
  }
}

/** All tiles of this React commit are in the queue before the first call. */
export function loadNext() {
  if (!changed || document.hidden) return
  changed = false
  if (ready.size) {
    const budget = pixelBudget()
    for (const { image, tile } of nearest(ready)) {
      // A file bigger than the whole budget gets one turn by itself.
      if (pixels && pixels + tile.pixels > budget) break
      decode(image, tile)
    }
  }
  // Keep a network batch in flight, but avoid building an unbounded decode backlog.
  const limit = mostAtOnce() - ready.size
  if (previews.size || transfers.size >= limit || !waiting.size) return
  const spare = limitedConnection() ? 0 : Math.floor(mostAtOnce() / 4)
  for (const { image, tile, far } of nearest(waiting)) {
    if (transfers.size >= limit || (far > 0 && reserve >= spare)) break
    if (far > 0 && tile.grid && !tile.grid.mayLoadAhead()) continue
    if (tile.grid?.now) {
      tile.grid.waiting.add(planImages)
      continue
    }
    begin(image, tile, far > 0)
  }
}

export function queueImage(image: HTMLImageElement, grid: Grid, start: () => void) {
  waiting.set(image, { grid, start })
  changed = true
  return () => void waiting.delete(image)
}

export function releaseImage(image: HTMLImageElement) {
  waiting.delete(image)
  if (ready.delete(image)) planImages()
  transfers.get(image)?.()
  decoding.get(image)?.()
  // Only release this element's interest. Other tiles can still use the same file.
  queueMicrotask(() => {
    if (!image.isConnected && !image.complete) {
      image.removeAttribute('srcset')
      image.removeAttribute('src')
    }
  })
}

/** For tests, where no image ever arrives. */
export function forgetImages() {
  waiting.clear()
  ready.clear()
  previews.clear()
  transfers.forEach((end) => end())
  decoding.forEach((end) => end())
  if (frame !== undefined) cancelAnimationFrame(frame)
  frame = undefined
}
