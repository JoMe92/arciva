import {
  editModelUrl,
  fillOnServer,
  findObjectOnServer,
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
import { formatPercent } from '../../../shared/format'
import { canDo } from '../../../shared/library'

/** What takes long, to be shown. */
export type Report = (text: string | null) => void

const FILES: Record<ModelJob['type'], string[]> = {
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

const cannot = new Set<ModelJob['type']>()
let worker: Worker | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let lastId = 0

function crashedBefore(type: ModelJob['type']): boolean {
  try {
    return sessionStorage.getItem(RUNNING) === type
  } catch {
    return false
  }
}
function noteRunning(type: ModelJob['type'] | null) {
  try {
    if (type) sessionStorage.setItem(RUNNING, type)
    else sessionStorage.removeItem(RUNNING)
  } catch {
    // Only a precaution.
  }
}

function stop() {
  clearTimeout(idle)
  worker?.terminate()
  worker = null
}

function runInWorker<T>(job: ModelJob, report: Report): Promise<T> {
  clearTimeout(idle)
  worker ??= new ModelWorker()
  const current = worker
  const id = ++lastId
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const finish = (result: () => void) => {
      clearTimeout(timer)
      current.removeEventListener('message', receive)
      current.removeEventListener('error', fail)
      result()
    }
    const wait = () => {
      clearTimeout(timer)
      timer = setTimeout(() => finish(() => reject(new Error(t('No answer')))), PATIENCE_MS)
    }
    const fail = () => finish(() => reject(new Error(t('The worker failed'))))
    const receive = ({ data }: MessageEvent<ModelAnswer>) => {
      if (data.id !== id) return
      if (data.type === 'loading') {
        wait()
        report(
          data.done < 1
            ? t('Loading the model, {value}', { value: formatPercent(data.done) })
            : null
        )
      } else if (data.type === 'result') finish(() => resolve(data.result as T))
      else finish(() => reject(new Error(data.message)))
    }
    current.addEventListener('message', receive)
    current.addEventListener('error', fail)
    wait()
    const urls = Object.fromEntries(FILES[job.type].map((name) => [name, editModelUrl(name)]))
    current.postMessage({ id, job, urls } satisfies ModelRequest)
  })
}

/** Null if this device cannot do it. */
async function onDevice<T>(job: ModelJob, report: Report): Promise<T | null> {
  // The worker loads the models from the server, and past the local library.
  if (!canDo('server')) return null
  const { type } = job
  // Browsers only have it for pages from https or from this computer.
  if (cannot.has(type) || !('gpu' in navigator) || !navigator.gpu) return null
  // The server can do it as well, and that costs next to nothing. The models are up to 135 MB.
  if (mayCost() && !(await hasModels(FILES[type].map(editModelUrl))) && (await reasonToAsk(null)))
    return null
  if (crashedBefore(type)) {
    cannot.add(type)
    noteRunning(null)
    return null
  }
  noteRunning(type)
  try {
    const result = await runInWorker<T>(job, report)
    idle = setTimeout(stop, KEEP_MS)
    return result
  } catch (error) {
    console.info(`The server takes over (${type}):`, error)
    cannot.add(type)
    stop()
    return null
  } finally {
    noteRunning(null)
    report(null)
  }
}

/** The object at some points of a photo. */
export async function findObject(
  source: PhotoSource,
  points: ObjectPoint[],
  report: Report
): Promise<FoundObject> {
  const image = await photoPixels(source.url, 1024, source.film)
  const job: ModelJob = {
    type: 'find',
    photo: source.url + JSON.stringify(source.film ?? ''),
    image,
    points,
  }
  return (
    (await onDevice<FoundObject>(job, report)) ?? (await findObjectOnServer(source.assetId, points))
  )
}

/** The RGBA image, with its transparent places filled from what is around them. */
export async function fillGap(image: ImageData, report: Report): Promise<Uint8Array> {
  return (
    (await onDevice<Uint8Array>({ type: 'fill', image }, report)) ??
    (await fillOnServer(image.data, image.width, image.height))
  )
}
