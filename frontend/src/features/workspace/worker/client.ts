import { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'
import type { QuickFixAdjustments as RendererAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import { fetchEditImage } from '../../../shared/api/editImages'
import { fetchTableContent } from '../../../shared/api/lookupTables'
import { decodePng } from '../../../shared/png'
import { needsPlainValues } from '../film/develop'
import type { FilmState } from '../film/types'
import { withGrainInSteps } from '../grain/draft'
import type { Position, Stroke } from '../layers/types'
import type { GuideMode, Guides } from '../perspective/geometry'
import { isApple, isNative } from '../../../shared/native'
import QuickFixWorker from './worker?worker'
import { loadFile } from '../../../shared/api/files'

/** What the renderer takes, and what is done to a scan of film before. */
export type QuickFixAdjustments = RendererAdjustments & {
  film?: FilmState
  // Renderers before the step for looks do not have it in their types.
  look?: { strength?: number; adjustments?: { lut?: { externalId?: string } } }
}

/** `url` is the preview of the photo, and `film` develops it if it is a scan of film. */
export type PhotoSource = {
  url: string
  assetId: string
  film?: FilmState | null
  onPhone?: boolean
}

let instance: QuickFixClient | null = null
let worker: Worker | null = null
let ready: Promise<QuickFixClient> | null = null
// The worker holds one source image, so its state is shared by every caller.
let loadedUrl: string | null = null
/** Masks and patches in the worker. */
const loadedImages = new Set<string>()
/** Lookup tables in the worker, the last used one at the end. */
const loadedTables = new Set<string>()
const MAX_TABLES = 12
let queue: Promise<unknown> = Promise.resolve()

/** Resolves once the WASM renderer can accept work; a failed start is retried on the next call. */
export function getQuickFixClient(): Promise<QuickFixClient> {
  if (!ready) {
    worker = new QuickFixWorker()
    if (isNative() && !isApple()) worker.postMessage({ type: 'PHONE' })
    const client = new QuickFixClient(worker)
    instance = client
    ready = client.init({}).then(
      () => client,
      (error) => {
        disposeQuickFixClient()
        throw error
      }
    )
  }
  return ready
}

/** Starts the renderer in a quiet moment, so the first edited photo does not wait for it. */
export function warmUpRenderer(): () => void {
  // Safari has no requestIdleCallback.
  const timer = setTimeout(() => {
    queue = queue.then(rehearse).catch(() => {
      // The next render tries again and reports the error.
    })
  }, 400)
  return () => clearTimeout(timer)
}

/**
 * Renders a small blank image. Browsers optimise WASM code only after it has run
 * once, which would otherwise slow down the first real render.
 */
async function rehearse() {
  if (loadedUrl) return
  const client = await getQuickFixClient()
  const edge = 384
  await client.setImage(new Uint8Array(edge * edge * 4).fill(128).buffer, edge, edge)
  await client.render(null, 0, 0, { crop: { rotation: 3 }, exposure: { exposure: 0.1 } })
}

function imageNames({ retouch = [], layers = [] }: QuickFixAdjustments): Set<string> {
  const steps = [...retouch, ...layers.flatMap((layer) => layer.mask ?? [])]
  return new Set(steps.flatMap((step) => ('image' in step ? step.image : [])))
}

/** The names of the lookup tables of the photo and of its look. */
const tableNames = ({ lut, look }: QuickFixAdjustments): Set<string> =>
  new Set(
    [lut?.externalId, look?.adjustments?.lut?.externalId].filter((name) => name !== undefined)
  )

/** Loads the lookup tables of `adjustments`. The client of the renderer only takes files. */
async function loadTables(adjustments: QuickFixAdjustments, signal: AbortSignal) {
  for (const name of tableNames(adjustments)) {
    if (!loadedTables.delete(name)) {
      const data = await fetchTableContent(name, signal)
      worker?.postMessage({ type: 'SET_TABLE', payload: { name, data } }, [data])
    }
    loadedTables.add(name)
  }
  while (loadedTables.size > MAX_TABLES) {
    const [oldest] = loadedTables
    loadedTables.delete(oldest)
    worker?.postMessage({ type: 'REMOVE_TABLE', payload: { name: oldest } })
  }
}

/** Loads the masks and patches that `adjustments` need, and forgets those of other photos. */
async function loadImages(
  client: QuickFixClient,
  assetId: string,
  adjustments: QuickFixAdjustments,
  otherPhoto: boolean,
  signal: AbortSignal
) {
  const needed = imageNames(adjustments)
  if (otherPhoto) {
    for (const name of loadedImages) {
      if (needed.has(name)) continue
      client.removeNamedImage(name)
      loadedImages.delete(name)
    }
  }
  const missing = [...needed].filter((name) => !loadedImages.has(name))
  await Promise.all(
    missing.map(async (name) => {
      const image = await decodePng(await fetchEditImage(assetId, name, signal))
      client.setNamedImage(name, image.data.buffer as ArrayBuffer, image.width, image.height)
      loadedImages.add(name)
    })
  )
}

/**
 * Loads the photo if needed and hands it to `work`. Calls run one after another, so no
 * caller can swap the source image between another caller's load and render.
 */
function withPhoto<T>(
  { url, assetId }: PhotoSource,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal,
  work: (client: QuickFixClient) => Promise<T>
): Promise<T> {
  const job = queue.then(async () => {
    signal.throwIfAborted()
    const client = await getQuickFixClient()
    try {
      const plain = needsPlainValues(adjustments.film)
      const wanted = plain ? `${url}#plain` : url
      const otherPhoto = loadedUrl !== wanted
      if (otherPhoto) {
        const response = await loadFile(url, { signal })
        if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
        const bitmap = await createImageBitmap(await response.blob(), {
          colorSpaceConversion: plain ? 'none' : 'default',
        })
        signal.throwIfAborted()
        loadedUrl = null
        await client.setImage(bitmap, bitmap.width, bitmap.height)
        loadedUrl = wanted
      }
      await loadImages(client, assetId, adjustments, otherPhoto, signal)
      await loadTables(adjustments, signal)
      return await work(client)
    } catch (error) {
      // Reload the source next time in case the worker lost its image.
      if (!signal.aborted) loadedUrl = null
      throw error
    }
  })
  queue = job.catch(() => undefined)
  return job
}

function toImageData(result: Awaited<ReturnType<QuickFixClient['render']>>): ImageData {
  const pixels = new Uint8ClampedArray(result.imageBitmap as ArrayBuffer)
  if (!result.width || pixels.length !== result.width * result.height * 4) {
    throw new Error('Renderer returned an invalid image')
  }
  return new ImageData(pixels, result.width, result.height)
}

/** A draft is smaller and much faster, for use while a slider moves. */
export function renderPhoto(
  source: PhotoSource,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal,
  draft = false
): Promise<ImageData> {
  return withPhoto(source, adjustments, signal, async (client) => {
    if (!draft) return toImageData(await client.render(null, 0, 0, adjustments))
    return toImageData(await client.render(null, 0, 0, withGrainInSteps(adjustments), 'draft'))
  })
}

/** Loads a photo that has no edits yet, so the first move of a slider does not wait for it. */
export const loadPhoto = (source: PhotoSource, signal: AbortSignal): Promise<void> =>
  withPhoto(source, {}, signal, async () => undefined)

/** At most this many masks and patches stay in the worker while thumbnails are rendered. */
const MAX_THUMB_IMAGES = 24

/** Renders a small picture and leaves the photo that the worker holds as it is. */
export function renderPixels(
  pixels: ImageData,
  assetId: string,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal
): Promise<ImageData> {
  const job = queue.then(async () => {
    signal.throwIfAborted()
    const client = await getQuickFixClient()
    await loadImages(client, assetId, adjustments, loadedImages.size > MAX_THUMB_IMAGES, signal)
    await loadTables(adjustments, signal)
    // A copy, because the worker takes it over.
    const { buffer } = pixels.data.slice()
    return toImageData(
      await client.render(buffer as ArrayBuffer, pixels.width, pixels.height, adjustments)
    )
  })
  queue = job.catch(() => undefined)
  return job
}

/** Where the layer at `index` applies, with one value for each pixel of the finished photo. */
export const renderLayerMask = (
  source: PhotoSource,
  adjustments: QuickFixAdjustments,
  index: number,
  signal: AbortSignal
) =>
  withPhoto(source, adjustments, signal, (client) => client.layerMask(adjustments, index, 'draft'))

/** A place that looks like the surroundings of what `strokes` cover, as an offset. */
export const findHealSource = (
  source: PhotoSource,
  strokes: Stroke[],
  signal: AbortSignal
): Promise<Position | null> =>
  // Without the film, the photo would have to be loaded again.
  withPhoto(source, source.film ? { film: source.film } : {}, signal, (client) =>
    client.healSource(strokes)
  )

/** Edges of buildings that should be upright or level, or null if none are clear enough. */
export const findGuides = (
  source: PhotoSource,
  mode: GuideMode,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal
): Promise<Guides | null> => {
  const { distortion } = adjustments
  const film = source.film ? { film: source.film } : {}
  const needed = { ...film, ...(distortion && { distortion }) }
  return withPhoto(source, needed, signal, async (client) => {
    // The released client does not have it in its types yet.
    const { findGuides: find } = client as unknown as {
      findGuides?: (mode: GuideMode, adjustments: object) => Promise<Guides | null>
    }
    return (await find?.call(client, mode, needed)) ?? null
  })
}

/** What `steps` make of a single color, one after another. Colors are from 0 to 1. */
export function renderColor(
  color: [number, number, number],
  steps: QuickFixAdjustments[],
  signal: AbortSignal
): Promise<[number, number, number]> {
  const job = queue.then(async () => {
    signal.throwIfAborted()
    const client = await getQuickFixClient()
    // The photo has to be loaded again afterwards.
    loadedUrl = null
    const edge = 8
    let pixel = color.map((value) => Math.round(value * 255))
    for (const step of steps) {
      const patch = new Uint8Array(edge * edge * 4).map((_, at) => pixel[at % 4] ?? 255)
      await client.setImage(patch.buffer, edge, edge)
      const result = await client.render(null, 0, 0, step)
      pixel = [...new Uint8Array(result.imageBitmap as ArrayBuffer).slice(0, 3)]
    }
    return pixel.map((value) => value / 255) as [number, number, number]
  })
  queue = job.catch(() => undefined)
  return job
}

/** Moves the edges of a mask to those in an RGBA image of the same size. */
export async function refineMask(
  image: Uint8Array | Uint8ClampedArray,
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number
): Promise<Uint8Array> {
  const client = await getQuickFixClient()
  // Copies, because the worker takes them over.
  const copy = (data: Uint8Array | Uint8ClampedArray) => data.slice().buffer as ArrayBuffer
  return client.refineMask(copy(image), copy(mask), width, height, radius)
}

function disposeQuickFixClient() {
  instance?.dispose()
  instance = null
  ready = null
  loadedUrl = null
  loadedImages.clear()
  loadedTables.clear()
  worker = null
}

if (import.meta.hot) {
  import.meta.hot.dispose(disposeQuickFixClient)
}
