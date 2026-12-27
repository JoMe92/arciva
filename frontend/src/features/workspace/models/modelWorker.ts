/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/webgpu'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import { MODELS } from './keptModels'
import type { FoundObject, ObjectPoint } from '../../../shared/api/editTools'

export type ModelJob =
  | {
      type: 'find'
      /** Names the photo, whose content is only looked at once. */
      photo: string
      image: ImageData
      /** Without any, the photo is only looked at, which takes longest. */
      points: ObjectPoint[]
    }
  /** Fills the transparent places. */
  | { type: 'fill'; image: ImageData }
  /** Opens what `fill` needs, before somebody has painted. */
  | { type: 'open' }
export type ModelRequest = { id: number; job: ModelJob; urls: Record<string, string> }
export type ModelAnswer =
  | { id: number; type: 'loading'; done: number }
  | { id: number; type: 'result'; result: FoundObject | Uint8Array | null }
  | { id: number; type: 'error'; message: string }

const scope = self as unknown as DedicatedWorkerGlobalScope
ort.env.wasm.wasmPaths = { wasm: wasmUrl }
ort.env.wasm.numThreads = 1
ort.env.logLevel = 'error'

const SIDE = 1024
const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]
/** As on the server, see object_tools.py. */
const LIMIT = 8

type Loading = (part: number) => void
const sessions = new Map<string, Promise<ort.InferenceSession>>()
let seen: { photo: string; embeddings: ort.InferenceSession.ReturnType } | null = null

async function read(url: string, onBytes: (count: number, total: number) => void) {
  const cache = await caches.open(MODELS).catch(() => null)
  const kept = await cache?.match(url)
  if (kept) return new Uint8Array(await kept.arrayBuffer())
  // The addresses are constants of our own page. The call stays here and not in loadFile(), so
  // that the security scan does not take every file of the interface for an address from outside.
  // eslint-disable-next-line no-restricted-globals
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok || !response.body) throw new Error(`Model not loaded (${response.status})`)
  const total = Number(response.headers.get('content-length')) || 0
  const parts: Uint8Array[] = []
  let count = 0
  const reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    count += value.length
    onBytes(count, total)
  }
  const file = new Blob(parts as BlobPart[])
  await cache?.put(url, new Response(file)).catch(() => undefined)
  return new Uint8Array(await file.arrayBuffer())
}

function session(name: string, urls: Record<string, string>, loading: Loading) {
  const known = sessions.get(name)
  if (known) return known
  const created = (async () => {
    const dataName = `${name}_data`
    const data = urls[dataName]
      ? await read(urls[dataName], (count, total) => loading(total ? count / total : 0))
      : null
    const model = await read(urls[name], (count, total) => {
      if (!data) loading(total ? count / total : 0)
    })
    loading(1)
    return ort.InferenceSession.create(model, {
      executionProviders: ['webgpu'],
      externalData: data ? [{ path: dataName, data }] : undefined,
    })
  })()
  sessions.set(name, created)
  created.catch(() => sessions.delete(name))
  return created
}

type Gpu = {
  requestAdapter(): Promise<{
    features: ReadonlySet<string>
    info?: { isFallbackAdapter?: boolean }
  } | null>
}

async function checkGpu(shortNumbers: boolean) {
  const { gpu } = navigator as unknown as { gpu?: Gpu }
  const adapter = await gpu?.requestAdapter()
  // Without a real graphics chip, the server is faster.
  if (!adapter || adapter.info?.isFallbackAdapter) throw new Error('No graphics chip')
  if (shortNumbers && !adapter.features.has('shader-f16')) throw new Error('No short numbers')
}

function stretched(image: ImageData): ort.Tensor {
  const context = new OffscreenCanvas(SIDE, SIDE).getContext('2d')
  const original = new OffscreenCanvas(image.width, image.height)
  original.getContext('2d')?.putImageData(image, 0, 0)
  if (!context) throw new Error('The browser has no canvas')
  context.drawImage(original, 0, 0, SIDE, SIDE)
  const { data } = context.getImageData(0, 0, SIDE, SIDE)
  const values = new Float32Array(3 * SIDE * SIDE)
  for (let color = 0; color < 3; color++) {
    for (let at = 0; at < SIDE * SIDE; at++)
      values[color * SIDE * SIDE + at] = (data[at * 4 + color] / 255 - MEAN[color]) / STD[color]
  }
  return new ort.Tensor('float32', values, [1, 3, SIDE, SIDE])
}

async function find(
  { photo, image, points }: Extract<ModelJob, { type: 'find' }>,
  urls: Record<string, string>,
  loading: Loading
): Promise<FoundObject | null> {
  await checkGpu(true)
  if (seen?.photo !== photo) {
    const encoder = await session('vision_encoder_fp16.onnx', urls, loading)
    seen = { photo, embeddings: await encoder.run({ pixel_values: stretched(image) }) }
  }
  const decoder = await session('prompt_encoder_mask_decoder_fp16.onnx', urls, () => undefined)
  if (!points.length) return null
  const places = Float32Array.from(points.flatMap(({ x, y }) => [x * SIDE, y * SIDE]))
  const labels = BigInt64Array.from(points, ({ keep }) => (keep ? 1n : 0n))
  const { iou_scores, pred_masks } = await decoder.run({
    ...seen.embeddings,
    input_points: new ort.Tensor('float32', places, [1, 1, points.length, 2]),
    input_labels: new ort.Tensor('int64', labels, [1, 1, points.length]),
    input_boxes: new ort.Tensor('float32', new Float32Array(), [1, 0, 4]),
  })
  const values = pred_masks.data as Float32Array
  // Some graphics chips give wrong results instead of an error.
  if (values.some(Number.isNaN)) throw new Error('No usable result')
  const count = values.length / 3
  return {
    scores: [...(iou_scores.data as Float32Array)],
    masks: [0, 1, 2].map((index) =>
      Uint8Array.from(
        values.subarray(index * count, (index + 1) * count),
        (value) => (Math.max(-1, Math.min(1, value / LIMIT)) + 1) * 127.5 + 0.5
      )
    ),
  }
}

async function openFill(urls: Record<string, string>, loading: Loading) {
  await checkGpu(false)
  return session('migan.onnx', urls, loading)
}

async function fill(image: ImageData, urls: Record<string, string>, loading: Loading) {
  const model = await openFill(urls, loading)
  const { data, width, height } = image
  const count = width * height
  const colors = new Uint8Array(3 * count)
  const keep = new Uint8Array(count)
  for (let at = 0; at < count; at++) {
    for (let color = 0; color < 3; color++) colors[color * count + at] = data[at * 4 + color]
    keep[at] = data[at * 4 + 3] < 128 ? 0 : 255
  }
  const { result } = await model.run({
    image: new ort.Tensor('uint8', colors, [1, 3, height, width]),
    mask: new ort.Tensor('uint8', keep, [1, 1, height, width]),
  })
  const filled = result.data as Uint8Array
  const pixels = new Uint8Array(4 * count).fill(255)
  for (let color = 0; color < 3; color++) {
    for (let at = 0; at < count; at++) pixels[at * 4 + color] = filled[color * count + at]
  }
  return pixels
}

async function run(job: ModelJob, urls: Record<string, string>, loading: Loading) {
  if (job.type === 'find') return find(job, urls, loading)
  if (job.type === 'fill') return fill(job.image, urls, loading)
  await openFill(urls, loading)
  return null
}

let queue: Promise<unknown> = Promise.resolve()
scope.onmessage = ({ data: { id, job, urls } }: MessageEvent<ModelRequest>) => {
  const send = (answer: ModelAnswer) => scope.postMessage(answer)
  const loading: Loading = (done) => send({ id, type: 'loading', done })
  queue = queue.then(async () => {
    try {
      send({ id, type: 'result', result: await run(job, urls, loading) })
    } catch (error) {
      send({ id, type: 'error', message: error instanceof Error ? error.message : String(error) })
    }
  })
}
