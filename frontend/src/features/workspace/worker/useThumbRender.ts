import { useEffect, useRef, useState } from 'react'
import { needsPlainValues } from '../film/develop'
import { renderPixels, type QuickFixAdjustments } from './client'
import { loadFile } from '../../../shared/api/files'

type Job = {
  assetId: string
  url: string
  key: string
  adjustments: QuickFixAdjustments
  signal: AbortSignal
  done: (thumb: Thumb) => void
}
type Thumb = { url: string; key: string; image: ImageData }

/** Without compression. Thumbnails of one photo have between half a megabyte and seven. */
const MAX_BYTES = 200 * 1024 * 1024

/** Newest render of each photo, so that tiles have it at once when they come back. */
const finished = new Map<string, Thumb>()
/** Pixels of the unedited files. Null while they are loading. */
const sources = new Map<string, ImageData | null>()
/**
 * One job for each tile. A newer job keeps the place of the one it replaces, and a tile
 * that was rendered goes to the end, so all photos follow a slider equally fast.
 */
const waiting = new Map<object, Job>()
let running = false

/** Keeps what was used last, and always the newest one. */
function keep<Value>(
  map: Map<string, Value>,
  key: string,
  value: Value,
  imageOf: (value: Value) => ImageData | null
) {
  map.delete(key)
  map.set(key, value)
  let bytes = 0
  for (const kept of map.values()) bytes += imageOf(kept)?.data.byteLength ?? 0
  for (const [oldest, kept] of map) {
    if (bytes <= MAX_BYTES || oldest === key) return
    const image = imageOf(kept)
    // It is still loading, and needs nothing yet.
    if (!image) continue
    bytes -= image.data.byteLength
    map.delete(oldest)
  }
}
const keepSource = (source: string, image: ImageData | null) =>
  keep(sources, source, image, (kept) => kept)

/** What to load. The same file has other colors when it is read as film. */
const sourceOf = ({ url, adjustments }: Pick<Job, 'url' | 'adjustments'>) =>
  needsPlainValues(adjustments.film) ? `${url}#plain` : url

async function readPixels(source: string): Promise<ImageData> {
  const [url, plain] = source.split('#')
  const response = await loadFile(url)
  if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: plain ? 'none' : 'default',
  })
  const { width, height } = bitmap
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Could not get a canvas')
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return context.getImageData(0, 0, width, height)
}

async function loadSource(source: string) {
  keepSource(source, null)
  try {
    keepSource(source, await readPixels(source))
  } catch (error) {
    console.error('Loading a thumbnail failed:', error)
    // The next change tries again.
    sources.delete(source)
    for (const [tile, job] of waiting) if (sourceOf(job) === source) waiting.delete(tile)
  }
  void work()
}

/** The thumbnail at `url` with its edits. One that a tile has drawn already is there at once. */
export async function renderThumb(
  assetId: string,
  url: string,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal
): Promise<ImageData> {
  const key = JSON.stringify(adjustments)
  const known = finished.get(assetId)
  if (known?.url === url && known.key === key) return known.image
  const source = sourceOf({ url, adjustments })
  const pixels = sources.get(source) ?? (await readPixels(source))
  keepSource(source, pixels)
  const image = await renderPixels(pixels, assetId, adjustments, signal)
  keep(finished, assetId, { url, key, image }, (kept) => kept.image)
  return image
}

/** Renders what is waiting. Files that take long to load do not hold up the others. */
async function work() {
  if (running) return
  running = true
  for (;;) {
    const next = [...waiting].find(([, job]) => sources.get(sourceOf(job)))
    if (!next) break
    const [tile, job] = next
    waiting.delete(tile)
    const source = sourceOf(job)
    const pixels = sources.get(source) as ImageData
    keepSource(source, pixels)
    try {
      const image = await renderPixels(pixels, job.assetId, job.adjustments, job.signal)
      const thumb = { url: job.url, key: job.key, image }
      keep(finished, job.assetId, thumb, (kept) => kept.image)
      if (!job.signal.aborted) job.done(thumb)
    } catch (error) {
      if (!job.signal.aborted) console.error('Rendering a thumbnail failed:', error)
    }
  }
  running = false
  // Files that were dropped to save memory.
  for (const job of waiting.values()) {
    const source = sourceOf(job)
    if (!sources.has(source)) void loadSource(source)
  }
}

/**
 * The thumbnail at `url` with its edits, or null as long as there is none. While newer
 * edits are rendered, the previous picture stays. Unless it `mayRender`, it only gives
 * what is there already.
 */
export function useThumbRender(
  assetId: string,
  url: string | null,
  adjustments: QuickFixAdjustments | null,
  mayRender = true
): ImageData | null {
  const [thumb, setThumb] = useState(() => {
    const known = finished.get(assetId)
    return known?.url === url ? known : null
  })
  const tileRef = useRef({})
  const signalRef = useRef<AbortSignal | null>(null)

  useEffect(() => {
    const tile = tileRef.current
    const controller = new AbortController()
    signalRef.current = controller.signal
    return () => {
      controller.abort()
      waiting.delete(tile)
    }
  }, [])

  const key = adjustments && url ? JSON.stringify(adjustments) : null
  useEffect(() => {
    const tile = tileRef.current
    const signal = signalRef.current
    const known = finished.get(assetId)
    const ready = known?.url === url && known?.key === key ? known : null
    if (!url || !key || !signal || ready) {
      waiting.delete(tile)
      // Without a file, the photo was turned or replaced, and the old picture is wrong.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the render was kept outside of React
      if (ready || !url) setThumb(ready)
      return
    }
    if (!mayRender) return
    const job: Job = {
      assetId,
      url,
      key,
      adjustments: JSON.parse(key) as QuickFixAdjustments,
      signal,
      done: setThumb,
    }
    waiting.set(tile, job)
    const source = sourceOf(job)
    if (sources.has(source)) void work()
    else void loadSource(source)
  }, [assetId, key, mayRender, url])

  return key && thumb ? thumb.image : null
}
