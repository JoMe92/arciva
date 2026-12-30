import { useContext, useEffect, useRef, useState } from 'react'
import { needsPlainValues } from '../film/develop'
import { renderPixels, type QuickFixAdjustments } from './client'
import { isApple, isNative } from '../../../shared/native'
import { ImageHistory } from '../../../shared/recentImages'
import { PixelCache, previewBudget } from './previewMemory'
import { loadFile } from '../../../shared/api/files'
import { ThumbSource } from './thumbSource'
import { SharedInputs, type Priority } from './renderQueue'

type Job = {
  assetId: string
  account: string | null
  source: string
  key: string
  adjustments: QuickFixAdjustments
  inSight: boolean
  signal: AbortSignal
  done: (thumb: Thumb) => void
}
type Thumb = { assetId: string; source: string; key: string; image: ImageData }

const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
const cache = new PixelCache<Thumb | ThumbSource>(
  previewBudget(isNative() && !isApple(), memory),
  (entry) => {
    if (entry instanceof ThumbSource) entry.release()
  }
)
const sources = new SharedInputs<ThumbSource>((entry) => entry.release())
const loading = new Map<string, AbortController>()
const MAX_LOADS = 3

const resultKey = (assetId: string, source: string) => JSON.stringify(['result', assetId, source])
const finished = (id: string, source: string) =>
  cache.get(resultKey(id, source)) as Thumb | undefined
const original = (source: string) => cache.get(source) as ThumbSource | undefined
const keepThumb = (id: string, thumb: Thumb) =>
  cache.put(resultKey(id, thumb.source), thumb, thumb.image.data.byteLength)
/**
 * One job for each tile. A newer job keeps the place of the one it replaces, and a tile
 * that was rendered goes to the end, so all photos follow a slider equally fast.
 */
const waiting = new Map<object, Job>()
let running = false

/** The URL includes the file version. Film may require different colour conversion. */
const sourceOf = (account: string | null, url: string, plain: boolean, edge?: number) =>
  JSON.stringify([account, url, plain, edge])

async function readSource(source: string, priority: Priority, signal: AbortSignal) {
  const input = await sources.read(source, priority, signal, async (stop) => {
    const [, url, plain, edge] = JSON.parse(source)
    const response = await loadFile(url, { signal: stop })
    if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
    const blob = await response.blob()
    stop.throwIfAborted()
    const bitmap = await createImageBitmap(blob, {
      colorSpaceConversion: plain ? 'none' : 'default',
    })
    return new ThumbSource(bitmap, edge)
  })
  signal.throwIfAborted()
  const pixels = input.value!
  if (!cache.has(source)) cache.put(source, pixels.retain(), pixels.bytes)
  return pixels
}

async function loadSource(source: string) {
  const controller = new AbortController()
  loading.set(source, controller)
  try {
    await readSource(source, 'tile', controller.signal)
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error('Loading a thumbnail failed:', error)
      for (const [tile, job] of waiting) if (job.source === source) waiting.delete(tile)
    }
  } finally {
    controller.abort()
    loading.delete(source)
    schedule()
  }
}

/** A file may serve several tiles. Only cancel once the last one has left. */
function schedule() {
  const needed = new Set<string>()
  const ahead = new Set<string>()
  for (const job of waiting.values()) {
    if (!cache.has(job.source)) (job.inSight ? needed : ahead).add(job.source)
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

async function draw(pixels: ThumbSource, job: Omit<Job, 'done' | 'inSight'>, priority: Priority) {
  const { assetId, adjustments, signal, account, source, key } = job
  pixels.retain()
  const before = pixels.bytes
  try {
    const image = await renderPixels(pixels, assetId, adjustments, signal, priority, account)
    signal.throwIfAborted()
    if (before !== pixels.bytes && original(source) === pixels)
      cache.put(source, pixels.retain(), pixels.bytes)
    const thumb = { assetId, source, key, image }
    keepThumb(assetId, thumb)
    return thumb
  } catch (error) {
    if (!signal.aborted && original(source) === pixels) cache.delete(source)
    throw error
  } finally {
    pixels.release()
  }
}

/** The first small picture of the open photo can share a tile's input without waiting for it. */
export async function renderThumb(
  assetId: string,
  url: string,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal,
  account: string | null = null
): Promise<ImageData> {
  signal.throwIfAborted()
  const key = JSON.stringify(adjustments)
  const source = sourceOf(account, url, needsPlainValues(adjustments.film))
  const known = finished(assetId, source)
  if (known?.key === key) return known.image
  const stop = new AbortController()
  const leave = () => stop.abort(signal.reason)
  signal.addEventListener('abort', leave, { once: true })
  try {
    const pixels = original(source) ?? (await readSource(source, 'photo', stop.signal))
    signal.throwIfAborted()
    return (await draw(pixels, { assetId, account, source, key, adjustments, signal }, 'photo'))
      .image
  } finally {
    signal.removeEventListener('abort', leave)
    stop.abort()
  }
}

/** Renders what is waiting. Files that take long to load do not hold up the others. */
async function work() {
  if (running) return
  running = true
  let drew = false
  for (;;) {
    const ready = [...waiting].filter(([, job]) => cache.has(job.source))
    const next = ready.find(([, job]) => job.inSight) ?? ready[0]
    if (!next) break
    const [tile, job] = next
    drew = true
    waiting.delete(tile)
    try {
      const thumb = await draw(original(job.source)!, job, 'tile')
      if (!job.signal.aborted) job.done(thumb)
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
  const { account } = useContext(ImageHistory)
  const source =
    url && adjustments ? sourceOf(account, url, needsPlainValues(adjustments.film), edge) : null
  const [thumb, setThumb] = useState(() => (source ? finished(assetId, source) : null))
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
  }, [assetId, source, mayRender])

  const key = adjustments && source ? JSON.stringify(adjustments) : null
  useEffect(() => {
    const tile = tileRef.current
    const known = source ? finished(assetId, source) : null
    const ready = known?.key === key ? known : null
    if (!source || !key || !adjustments || ready || !mayRender) {
      // Undo can return to a cache hit before a different edit finishes rendering.
      tile.controller?.abort()
      if (waiting.delete(tile)) schedule()
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the render was kept outside of React
      if (ready || !source) setThumb(ready)
      return
    }
    // The grid follows intermediate positions of a slider. A look only shows its final values.
    if (exact) tile.controller?.abort()
    if (!tile.controller || tile.controller.signal.aborted) tile.controller = new AbortController()
    waiting.set(tile, {
      assetId,
      account,
      source,
      key,
      adjustments,
      inSight: inSightRef.current,
      signal: tile.controller.signal,
      done: setThumb,
    })
    schedule()
  }, [assetId, source, exact, key, mayRender])

  if (
    !key ||
    !thumb ||
    thumb.assetId !== assetId ||
    thumb.source !== source ||
    (exact && thumb.key !== key)
  )
    return null
  return thumb.image
}
