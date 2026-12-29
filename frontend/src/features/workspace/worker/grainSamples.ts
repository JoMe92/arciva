import { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'
import type { QuickFixAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import type { QuickFixGrainState } from '../edits/detail'
import QuickFixWorker from './worker?worker'

/**
 * Puts grain on small parts of a photo, in a worker of its own: the first use of each film takes up
 * to a second, and the preview must not wait for it.
 */

/** A finished part of a photo, one of its pixels for each pixel of the photo. */
export type PhotoPart = {
  /** The same for all parts of the same place of a photo. */
  key: string
  image: ImageData
  /** The size of the whole photo and the place of this part in it, in pixels. */
  photo: { width: number; height: number; x: number; y: number }
}

/** So that the films are still known when the tool is opened again soon. */
const KEEP_MS = 30_000

let client: Promise<QuickFixClient> | null = null
let users = 0
let timer: ReturnType<typeof setTimeout> | undefined
let queue: Promise<unknown> = Promise.resolve()

function start(): Promise<QuickFixClient> {
  client ??= (async () => {
    const started = new QuickFixClient(new QuickFixWorker())
    try {
      await started.init({})
      return started
    } catch (error) {
      client = null
      started.dispose()
      throw error
    }
  })()
  return client
}

/** Keeps the worker for as long as somebody needs samples. */
export function keepSampleWorker(): () => void {
  users += 1
  clearTimeout(timer)
  return () => {
    users -= 1
    if (users) return
    timer = setTimeout(() => {
      void client?.then(
        (started) => started.dispose(),
        () => undefined
      )
      client = null
    }, KEEP_MS)
  }
}

export function drawGrain(
  { image, photo }: PhotoPart,
  grain: QuickFixGrainState,
  signal: AbortSignal
): Promise<ImageData> {
  const job = queue.then(async () => {
    signal.throwIfAborted()
    const started = await start()
    const { width, height } = image
    // `photo` is not part of what is saved: only a renderer that sees a part needs it.
    const adjustments = { grain: { ...grain, photo } } as QuickFixAdjustments
    // A copy, because the worker takes it over.
    const { buffer } = image.data.slice()
    const result = await started.render(buffer as ArrayBuffer, width, height, adjustments)
    return new ImageData(
      new Uint8ClampedArray(result.imageBitmap as ArrayBuffer),
      result.width,
      result.height
    )
  })
  queue = job.catch(() => undefined)
  return job
}
