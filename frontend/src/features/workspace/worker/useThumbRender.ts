import { useEffect, useRef, useState } from 'react'
import { needsPlainValues } from '../film/develop'
import { renderPixels, type QuickFixAdjustments } from './client'
import { isApple, isNative } from '../../../shared/native'
import { PixelCache, previewBudget } from './previewMemory'
import { loadFile } from '../../../shared/api/files'

type Job = {
  assetId: string
  url: string
  key: string
  adjustments: QuickFixAdjustments
  /** The longest side of a smaller picture, which is ready sooner. */
  edge?: number
  /** It is on the screen, so it comes before the others. */
  inSight: boolean
  signal: AbortSignal
  done: (thumb: Thumb) => void
}
type Thumb = { url: string; key: string; image: ImageData }

const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
const cache = new PixelCache<Thumb | ImageData>(previewBudget(isNative() && !isApple(), memory))
const loading = new Map<string, AbortController>()
const MAX_LOADS = 3

const finished = (id: string) => cache.get('result:' + id) as Thumb | undefined
const original = (source: string) => cache.get(source) as ImageData | undefined
const keepThumb = (id: string, thumb: Thumb) =>
  cache.put('result:' + id, thumb, thumb.image.data.byteLength)
/**
 * One job for each tile. A newer job keeps the place of the one it replaces, and a tile
 * that was rendered goes to the end, so all photos follow a slider equally fast.
 */
const waiting = new Map<object, Job>()
let running = false

/** What to load. The same file has other colors when it is read as film. */
const sourceOf = ({ url, adjustments, edge }: Pick<Job, 'url' | 'adjustments' | 'edge'>) =>
  `${url}#${needsPlainValues(adjustments.film) ? 'plain' : ''}#${edge ?? ''}`

async function readPixels(source: string, signal: AbortSignal): Promise<ImageData> {
  const [url, plain, edge] = source.split('#')
  const response = await loadFile(url, { signal })
  if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: plain ? 'none' : 'default',
  })
  try {
    signal.throwIfAborted()
    const scale = edge ? Math.min(1, Number(edge) / Math.max(bitmap.width, bitmap.height)) : 1
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const context = new OffscreenCanvas(width, height).getContext('2d', {
      willReadFrequently: true,
    })
    if (!context) throw new Error('Could not get a canvas')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    return context.getImageData(0, 0, width, height)
  } finally {
    bitmap.close()
  }
}

async function loadSource(source: string) {
  const controller = new AbortController()
  loading.set(source, controller)
  try {
    const image = await readPixels(source, controller.signal)
    if (!controller.signal.aborted) cache.put(source, image, image.data.byteLength)
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error('Loading a thumbnail failed:', error)
      for (const [tile, job] of waiting) if (sourceOf(job) === source) waiting.delete(tile)
    }
  } finally {
    loading.delete(source)
    schedule()
  }
}

/** A file may serve several tiles. Only cancel once the last one has left. */
function schedule() {
  const needed = new Set<string>()
  const ahead = new Set<string>()
  for (const job of waiting.values()) {
    const source = sourceOf(job)
    if (!cache.has(source)) (job.inSight ? needed : ahead).add(source)
  }
  for (const [source, controller] of loading) {
    if (!needed.has(source) && !ahead.has(source)) controller.abort()
  }
  // Avoid decoding an entire screen ahead of a slow renderer and evicting its next input.
  if (!running) {
    void work()
    for (const source of [...needed, ...ahead]) {
      if (loading.size >= MAX_LOADS) break
      if (!loading.has(source)) void loadSource(source)
    }
  }
}

/** The thumbnail at `url` with its edits. One that a tile has drawn already is there at once. */
export async function renderThumb(
  assetId: string,
  url: string,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal
): Promise<ImageData> {
  const key = JSON.stringify(adjustments)
  const known = finished(assetId)
  if (known?.url === url && known.key === key) return known.image
  const source = sourceOf({ url, adjustments })
  const pixels = original(source) ?? (await readPixels(source, signal))
  cache.put(source, pixels, pixels.data.byteLength)
  const image = await renderPixels(pixels, assetId, adjustments, signal)
  if (!signal.aborted) keepThumb(assetId, { url, key, image })
  return image
}

/** Renders what is waiting. Files that take long to load do not hold up the others. */
async function work() {
  if (running) return
  running = true
  let drew = false
  for (;;) {
    const ready = [...waiting].filter(([, job]) => cache.has(sourceOf(job)))
    const next = ready.find(([, job]) => job.inSight) ?? ready[0]
    if (!next) break
    const [tile, job] = next
    drew = true
    waiting.delete(tile)
    const source = sourceOf(job)
    const pixels = original(source)!
    try {
      const image = await renderPixels(pixels, job.assetId, job.adjustments, job.signal)
      // The worker can finish after the tile has returned to an already cached edit.
      if (job.signal.aborted) continue
      const thumb = { url: job.url, key: job.key, image }
      keepThumb(job.assetId, thumb)
      job.done(thumb)
    } catch (error) {
      if (!job.signal.aborted) console.error('Rendering a thumbnail failed:', error)
    }
  }
  running = false
  if (drew) schedule()
}

/**
 * The thumbnail at `url` with its edits, or null as long as there is none. While newer
 * edits are rendered, the previous picture stays. Unless it `mayRender`, it only gives
 * what is there already. With `edge`, it is a smaller picture. `exact` shows no picture of
 * other edits or of another photo in the meantime.
 */
export function useThumbRender(
  assetId: string,
  url: string | null,
  adjustments: QuickFixAdjustments | null,
  mayRender = true,
  {
    edge,
    inSight = true,
    exact = false,
  }: { edge?: number; inSight?: boolean; exact?: boolean } = {}
): ImageData | null {
  const [thumb, setThumb] = useState(() => {
    const known = finished(assetId)
    return known?.url === url ? known : null
  })
  const tileRef = useRef<{ controller?: AbortController }>({})
  const inSightRef = useRef(inSight)
  useEffect(() => {
    inSightRef.current = inSight
    const job = waiting.get(tileRef.current)
    if (job) job.inSight = inSight
  }, [inSight])

  useEffect(() => {
    const tile = tileRef.current
    return () => {
      tile.controller?.abort()
      waiting.delete(tile)
      schedule()
    }
  }, [])

  const key = adjustments && url ? JSON.stringify(adjustments) : null
  useEffect(() => {
    const tile = tileRef.current
    const known = finished(assetId)
    const ready = known?.url === url && known?.key === key ? known : null
    if (!url || !key || ready || !mayRender) {
      tile.controller?.abort()
      if (waiting.delete(tile)) schedule()
      // Without a file, the photo was turned or replaced, and the old picture is wrong.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the render was kept outside of React
      if (ready || !url) setThumb(ready)
      return
    }
    // The grid follows intermediate positions of a slider. A look only shows its final values.
    if (exact) tile.controller?.abort()
    if (!tile.controller || tile.controller.signal.aborted) tile.controller = new AbortController()
    const job: Job = {
      assetId,
      url,
      key,
      adjustments: JSON.parse(key) as QuickFixAdjustments,
      edge,
      inSight: inSightRef.current,
      signal: tile.controller.signal,
      done: setThumb,
    }
    waiting.set(tile, job)
    schedule()
  }, [assetId, edge, exact, key, mayRender, url])

  if (!key || !thumb || (exact && (thumb.key !== key || thumb.url !== url))) return null
  return thumb.image
}
