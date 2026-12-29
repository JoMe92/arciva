import { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'
import type { QuickFixAdjustments as RendererAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import { fetchEditImage } from '../../../shared/api/editImages'
import { fetchTableContent } from '../../../shared/api/lookupTables'
import { watchLogouts } from '../../../shared/api/early'
import { RenderQueue, SharedInputs, type Priority, type Input } from './renderQueue'
import { accountOfOpenPhoto } from './previewMemory'
import { ThumbSource } from './thumbSource'
import { decodePng, type Pixels } from '../../../shared/png'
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
  account?: string | null
}

let instance: QuickFixClient | null = null
let worker: Worker | null = null
let ready: Promise<QuickFixClient> | null = null
// The worker holds one source image, so its state is shared by every caller.
let loadedUrl: string | null = null
/** Masks and patches in the worker. */
const loadedImages = new Map<string, string>()
/** Lookup tables in the worker, the last used one at the end. */
const loadedTables = new Map<string, string>()
const MAX_TABLES = 12
const renderer = new RenderQueue()
// Bound decoded inputs waiting for the worker as well as concurrent reads.
const jobs = new RenderQueue(5, 3)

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
    void renderer.run('tile', new AbortController().signal, rehearse).catch(() => {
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

const photos = new SharedInputs<ImageBitmap>((bitmap) => bitmap.close())
const images = new SharedInputs<Pixels>()
const tables = new SharedInputs<ArrayBuffer>()

let session = 0
let ended = watchLogouts()

/** Calls outside the React views also need fresh inputs after sign-out. */
function scope(account?: string | null) {
  if (ended()) {
    session++
    ended = watchLogouts()
  }
  return JSON.stringify([session, account])
}

async function readPhoto(url: string, plain: boolean, signal: AbortSignal) {
  const response = await loadFile(url, { signal })
  if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
  const file = await response.blob()
  signal.throwIfAborted()
  return createImageBitmap(file, { colorSpaceConversion: plain ? 'none' : 'default' })
}

type Request = {
  assetId: string
  account?: string | null
  url?: string
  priority?: Priority
}

/** Prepare independent files together. Only the worker state and its use need one turn. */
function withInputs<T>(
  { assetId, url, account, priority = 'tile' }: Request,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal,
  work: (client: QuickFixClient) => Promise<T>
): Promise<T> {
  const owner = scope(account === undefined && url ? accountOfOpenPhoto(assetId, url) : account)
  const plain = needsPlainValues(adjustments.film)
  const source = url ? JSON.stringify([owner, assetId, url, plain]) : null
  const imageOwner = JSON.stringify([owner, assetId])
  const masks = imageNames(adjustments)
  const luts = tableNames(adjustments)
  return jobs.run(priority, signal, async () => {
    const stop = new AbortController()
    const leave = () => stop.abort(signal.reason)
    signal.addEventListener('abort', leave, { once: true })
    try {
      const preparedImages = new Map<string, Input<Pixels>>()
      const preparedTables = new Map<string, Input<ArrayBuffer>>()
      let photo: Input<ImageBitmap> | undefined
      for (;;) {
        signal.throwIfAborted()
        // Worker construction can throw synchronously. Start it before any
        // reads that would otherwise be left without a rejection handler.
        const starting = getQuickFixClient()
        const preparing: Promise<unknown>[] = []
        if (url && source && loadedUrl !== source && !photo?.value) {
          preparing.push(
            photos
              .read(source, priority, stop.signal, (s) => readPhoto(url, plain, s))
              .then((input) => {
                photo = input
              })
          )
        }
        for (const name of masks) {
          if (loadedImages.get(name) === imageOwner || preparedImages.get(name)?.value) continue
          preparing.push(
            images
              .read(JSON.stringify([imageOwner, name]), priority, stop.signal, async (s) => {
                const file = await fetchEditImage(assetId, name, s)
                s.throwIfAborted()
                return decodePng(file)
              })
              .then((input) => preparedImages.set(name, input))
          )
        }
        for (const name of luts) {
          if (loadedTables.get(name) === owner || preparedTables.get(name)?.value) continue
          preparing.push(
            tables
              .read(JSON.stringify([owner, name]), priority, stop.signal, (s) =>
                fetchTableContent(name, s)
              )
              .then((input) => preparedTables.set(name, input))
          )
        }
        const [client] = await Promise.all([starting, ...preparing] as const)
        const result = await renderer.run(priority, signal, async () => {
          // A different turn may have evicted a hit, or transferred a shared buffer.
          // Leave immediately and prepare only those missing inputs outside the turn.
          const switchPhoto = source !== null && loadedUrl !== source
          if (switchPhoto && !photo?.value) return
          for (const name of masks) {
            if (loadedImages.get(name) !== imageOwner && !preparedImages.get(name)?.value) return
          }
          for (const name of luts) {
            if (loadedTables.get(name) !== owner && !preparedTables.get(name)?.value) return
          }
          if (switchPhoto) {
            const bitmap = photo!.take()
            loadedUrl = null
            try {
              await client.setImage(bitmap, bitmap.width, bitmap.height)
              loadedUrl = source
            } catch (error) {
              bitmap.close()
              throw error
            }
          }
          signal.throwIfAborted()
          if (switchPhoto || loadedImages.size + masks.size > MAX_THUMB_IMAGES) {
            for (const name of loadedImages.keys()) {
              if (masks.has(name)) continue
              client.removeNamedImage(name)
              loadedImages.delete(name)
            }
          }
          for (const name of masks) {
            if (loadedImages.get(name) === imageOwner) continue
            const image = preparedImages.get(name)!.take()
            client.setNamedImage(name, image.data.buffer as ArrayBuffer, image.width, image.height)
            loadedImages.set(name, imageOwner)
          }
          for (const name of luts) {
            const previous = loadedTables.get(name)
            if (previous !== owner) {
              if (previous) worker!.postMessage({ type: 'REMOVE_TABLE', payload: { name } })
              const data = preparedTables.get(name)!.take()
              worker!.postMessage({ type: 'SET_TABLE', payload: { name, data } }, [data])
            }
            loadedTables.delete(name)
            loadedTables.set(name, owner)
          }
          while (loadedTables.size > MAX_TABLES) {
            const [name] = loadedTables.keys()
            loadedTables.delete(name)
            worker!.postMessage({ type: 'REMOVE_TABLE', payload: { name } })
          }
          try {
            return { value: await work(client) }
          } catch (error) {
            if (source) loadedUrl = null
            throw error
          }
        })
        if (result) return result.value
      }
    } finally {
      signal.removeEventListener('abort', leave)
      stop.abort()
    }
  })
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
  draft = false,
  started?: () => void
): Promise<ImageData> {
  return withInputs({ ...source, priority: 'photo' }, adjustments, signal, async (client) => {
    started?.()
    if (!draft) return toImageData(await client.render(null, 0, 0, adjustments))
    return toImageData(await client.render(null, 0, 0, withGrainInSteps(adjustments), 'draft'))
  })
}

/** Loads a photo that has no edits yet, so the first move of a slider does not wait for it. */
export const loadPhoto = (source: PhotoSource, signal: AbortSignal): Promise<void> =>
  withInputs(source, {}, signal, async () => undefined)

/** At most this many masks and patches stay in the worker while thumbnails are rendered. */
const MAX_THUMB_IMAGES = 24

/** Renders a small picture and leaves the photo that the worker holds as it is. */
export function renderPixels(
  pixels: ImageData | ThumbSource,
  assetId: string,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal,
  priority: Priority = 'tile',
  account?: string | null
): Promise<ImageData> {
  return withInputs({ assetId, priority, account }, adjustments, signal, async (client) => {
    if (pixels instanceof ThumbSource)
      return toImageData(await pixels.render(client, worker!, adjustments))
    // Callers of the public pixel API keep their originals.
    const { buffer } = pixels.data.slice()
    return toImageData(
      await client.render(buffer as ArrayBuffer, pixels.width, pixels.height, adjustments)
    )
  })
}

/** Where the layer at `index` applies, with one value for each pixel of the finished photo. */
export const renderLayerMask = (
  source: PhotoSource,
  adjustments: QuickFixAdjustments,
  index: number,
  signal: AbortSignal
) =>
  withInputs(source, adjustments, signal, (client) => client.layerMask(adjustments, index, 'draft'))

/** A place that looks like the surroundings of what `strokes` cover, as an offset. */
export const findHealSource = (
  source: PhotoSource,
  strokes: Stroke[],
  signal: AbortSignal
): Promise<Position | null> =>
  // Without the film, the photo would have to be loaded again.
  withInputs(source, source.film ? { film: source.film } : {}, signal, (client) =>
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
  return withInputs(source, needed, signal, async (client) => {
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
  return renderer.run('tile', signal, async () => {
    signal.throwIfAborted()
    const client = await getQuickFixClient()
    // The photo has to be loaded again afterwards.
    loadedUrl = null
    const edge = 8
    let pixel = color.map((value) => Math.round(value * 255))
    for (const step of steps) {
      signal.throwIfAborted()
      const patch = new Uint8Array(edge * edge * 4).map((_, at) => pixel[at % 4] ?? 255)
      await client.setImage(patch.buffer, edge, edge)
      const result = await client.render(null, 0, 0, step)
      pixel = [...new Uint8Array(result.imageBitmap as ArrayBuffer).slice(0, 3)]
    }
    return pixel.map((value) => value / 255) as [number, number, number]
  })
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
