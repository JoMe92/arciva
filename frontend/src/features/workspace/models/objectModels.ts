import {
  editModelUrl,
  fillOnServer,
  findObjectOnServer,
  prepareObjectsOnServer,
  type FoundObject,
  type ObjectPoint,
} from '../../../shared/api/editTools'
import { photoPixels } from '../layers/photoPixels'
import type { PhotoSource } from '../worker/client'
import type { ModelAnswer, ModelJob, ModelRequest } from './modelWorker'
import { mayCost, reasonToAsk } from '../../../shared/mobileData'
import { hasModels } from './keptModels'
import ModelWorker from './modelWorker?worker'
import { t } from '../../../shared/i18n'
import { canDo } from '../../../shared/library'

/** How much of a model is loaded, from 0 to 1, and null once it is there. */
export type Report = (loaded: number | null) => void
/** The two models. */
type Kind = 'find' | 'fill'

const FILES: Record<Kind, string[]> = {
  find: ['vision_encoder_fp16.onnx', 'prompt_encoder_mask_decoder_fp16.onnx'].flatMap((name) => [
    name,
    `${name}_data`,
  ]),
  fill: ['migan.onnx'],
}
/** Models need much memory. */
const KEEP_MS = 3 * 60_000
/** Without a sign of life for this long, the server takes over. */
const PATIENCE_MS = 60_000
/** Still there after a phone has closed the page because of its memory. */
const RUNNING = 'arciva-model-running'

const cannot = new Set<Kind>()
let worker: Worker | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let lastId = 0
/** Ends the waiting for a worker that was stopped, as it says nothing itself. */
const running = new Set<(reason: Error) => void>()

function crashedBefore(type: Kind): boolean {
  try {
    return sessionStorage.getItem(RUNNING) === type
  } catch {
    return false
  }
}
function noteRunning(type: Kind | null) {
  try {
    if (type) sessionStorage.setItem(RUNNING, type)
    else sessionStorage.removeItem(RUNNING)
  } catch {
    // Only a precaution.
  }
}

// Leaving the page is no crash.
window.addEventListener('pagehide', () => noteRunning(null))

const stopped = () => new DOMException('The worker was stopped', 'AbortError')

function stop() {
  clearTimeout(idle)
  worker?.terminate()
  worker = null
  for (const end of [...running]) end(stopped())
}

function runInWorker<T>(
  kind: Kind,
  job: ModelJob,
  report: Report,
  signal: AbortSignal
): Promise<T> {
  clearTimeout(idle)
  worker ??= new ModelWorker()
  const current = worker
  const id = ++lastId
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const finish = (result: () => void) => {
      clearTimeout(timer)
      running.delete(end)
      current.removeEventListener('message', receive)
      current.removeEventListener('error', fail)
      signal.removeEventListener('abort', leave)
      result()
    }
    const end = (reason: Error) => finish(() => reject(reason))
    const wait = () => {
      clearTimeout(timer)
      timer = setTimeout(() => end(new Error(t('No answer'))), PATIENCE_MS)
    }
    const fail = () => end(new Error(t('The worker failed')))
    const leave = () => {
      end(stopped())
      // Nothing else ends what it calculates. The browser keeps the models that were loaded.
      const isPreparing = job.type === 'open' || (job.type === 'find' && !job.points.length)
      if (!running.size || !isPreparing) stop()
    }
    const receive = ({ data }: MessageEvent<ModelAnswer>) => {
      if (data.type === 'loading') {
        // Also for a job before this one, which it waits for.
        wait()
        report(data.done < 1 ? data.done : null)
      } else if (data.id !== id) return
      else if (data.type === 'result') finish(() => resolve(data.result as T))
      else end(new Error(data.message))
    }
    running.add(end)
    current.addEventListener('message', receive)
    current.addEventListener('error', fail)
    signal.addEventListener('abort', leave)
    wait()
    const urls = Object.fromEntries(FILES[kind].map((name) => [name, editModelUrl(name)]))
    current.postMessage({ id, job, urls } satisfies ModelRequest)
  })
}

/** `done` is false if this device cannot do it. */
async function onDevice<T>(
  kind: Kind,
  job: ModelJob,
  report: Report,
  signal: AbortSignal
): Promise<{ done: true; result: T } | { done: false }> {
  const no = { done: false } as const
  // The worker loads the models from the server, and past the local library.
  if (!canDo('server')) return no
  // Browsers only have it for pages from https or from this computer.
  if (cannot.has(kind) || !('gpu' in navigator) || !navigator.gpu) return no
  // The server can do it as well, and that costs next to nothing. The models are up to 135 MB.
  if (mayCost() && !(await hasModels(FILES[kind].map(editModelUrl))) && (await reasonToAsk(null)))
    return no
  signal.throwIfAborted()
  if (!running.size && crashedBefore(kind)) {
    cannot.add(kind)
    noteRunning(null)
    return no
  }
  noteRunning(kind)
  try {
    return { done: true, result: await runInWorker<T>(kind, job, report, signal) }
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    console.info(`The server takes over (${kind}):`, error)
    cannot.add(kind)
    if (!running.size) stop()
    return no
  } finally {
    if (!running.size) {
      noteRunning(null)
      clearTimeout(idle)
      if (worker) idle = setTimeout(stop, KEEP_MS)
    }
    report(null)
  }
}

const findJob = async (source: PhotoSource, points: ObjectPoint[]): Promise<ModelJob> => ({
  type: 'find',
  photo: source.url + JSON.stringify(source.film ?? ''),
  image: await photoPixels(source.url, 1024, source.film),
  points,
})

/** The object at some points of a photo. */
export async function findObject(
  source: PhotoSource,
  points: ObjectPoint[],
  report: Report,
  signal: AbortSignal
): Promise<FoundObject> {
  const job = await findJob(source, points)
  signal.throwIfAborted()
  const here = await onDevice<FoundObject>('find', job, report, signal)
  return here.done ? here.result : findObjectOnServer(source.assetId, points, signal)
}

/** The RGBA image, with its transparent places filled from what is around them. */
export async function fillGap(
  image: ImageData,
  report: Report,
  signal: AbortSignal
): Promise<Uint8Array> {
  const here = await onDevice<Uint8Array>('fill', { type: 'fill', image }, report, signal)
  return here.done ? here.result : fillOnServer(image.data, image.width, image.height, signal)
}

/** Loads the model and looks at the photo, before somebody taps an object. */
export async function prepareFinding(source: PhotoSource, signal: AbortSignal): Promise<void> {
  if (!canDo('objects')) return
  const job = await findJob(source, [])
  signal.throwIfAborted()
  const here = await onDevice('find', job, () => undefined, signal)
  if (!here.done) await prepareObjectsOnServer(source.assetId, signal)
}

/** Loads the model that fills gaps. The server opens it in no time. */
export async function prepareFilling(signal: AbortSignal): Promise<void> {
  await onDevice('fill', { type: 'open' }, () => undefined, signal)
}
