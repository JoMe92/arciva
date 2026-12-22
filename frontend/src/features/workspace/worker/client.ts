import { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'
import type { QuickFixAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import QuickFixWorker from './worker?worker'

export type { QuickFixAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'

let instance: QuickFixClient | null = null
let ready: Promise<QuickFixClient> | null = null
// The worker holds one source image, so its state is shared by every caller.
let loadedUrl: string | null = null
let queue: Promise<unknown> = Promise.resolve()

/** Resolves once the WASM renderer can accept work; a failed start is retried on the next call. */
export function getQuickFixClient(): Promise<QuickFixClient> {
  if (!ready) {
    const client = new QuickFixClient(new QuickFixWorker())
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

/**
 * Loads the photo if needed and renders it. Calls run one after another, so no
 * caller can swap the source image between another caller's load and render.
 * A draft is smaller and much faster, for use while a slider moves.
 */
export function renderPhoto(
  url: string,
  adjustments: QuickFixAdjustments,
  signal: AbortSignal,
  draft = false
): Promise<ImageData> {
  const job = queue.then(async () => {
    signal.throwIfAborted()
    const client = await getQuickFixClient()
    try {
      if (loadedUrl !== url) {
        const response = await fetch(url, { credentials: 'include', signal })
        if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
        const bitmap = await createImageBitmap(await response.blob())
        signal.throwIfAborted()
        loadedUrl = null
        await client.setImage(bitmap, bitmap.width, bitmap.height)
        loadedUrl = url
      }
      const result = await client.render(null, 0, 0, adjustments, draft ? 'draft' : undefined)
      const pixels = new Uint8ClampedArray(result.imageBitmap as ArrayBuffer)
      if (!result.width || pixels.length !== result.width * result.height * 4) {
        throw new Error('Renderer returned an invalid image')
      }
      return new ImageData(pixels, result.width, result.height)
    } catch (error) {
      // Reload the source next time in case the worker lost its image.
      if (!signal.aborted) loadedUrl = null
      throw error
    }
  })
  queue = job.catch(() => undefined)
  return job
}

function disposeQuickFixClient() {
  instance?.dispose()
  instance = null
  ready = null
  loadedUrl = null
}

if (import.meta.hot) {
  import.meta.hot.dispose(disposeQuickFixClient)
}
