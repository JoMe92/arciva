/**
 * Web Worker entry point for the Quick Fix Renderer.
 * Manages the WASM renderer instance and handles messages from the main thread.
 *
 * REWRITTEN LOCALLY TO FIX WASM LOADING PATH
 */
import init, {
  QuickFixRenderer,
  init_panic_hook,
  RendererOptions,
  ProcessOptions,
  find_heal_source,
  refine_mask,
} from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import * as rendererModule from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import wasmUrl from '@JoMe92/quickfix-renderer/quickfix_renderer_bg.wasm?url'

import { separateChannels, TonePreview } from './tonePreview'
import { DraftSize } from './previewMemory'
import { developFilm } from '../film/develop'
import type { FilmState } from '../film/types'
import type { Guides } from '../perspective/geometry'

const ctx = self as any
let renderer: QuickFixRenderer | null = null
let wasmInitPromise: Promise<void> | null = null

// Track the latest request ID to implement cancellation/superseding
let latestRequestId = 0
// Store source image data to avoid re-transferring on every render
let sourceImage: Uint8Array | null = null
let sourceWidth = 0
let sourceHeight = 0

// A smaller copy for renders while a slider moves
const DRAFT_SOURCE = 'draft'
const thumbnails = new Map<string, Uint8Array>()
let phone: DraftSize | null = null
const tones = new TonePreview()
let draftImage: { data: Uint8Array; width: number; height: number } | null = null

// Lookup tables by the name of their content. The renderer also keeps a copy of each one it
// was given, until it is freed itself. Removing a table here does not free that.
const tables = new Map<string, { data: Float32Array; size: number }>()
let currentTable: string | null = null
// Those that the renderer has for looks. Versions before the step for looks have no place for them.
type WithLooks = {
  set_look_lut?(table: { data: Float32Array; size: number } | null, name?: string): void
}
const tablesOfLooks = new Set<string>()

async function useTable(name: string | undefined) {
  const table = name === undefined ? undefined : tables.get(name)
  if (!renderer || !name || !table || name === currentTable) return
  await renderer.set_lut(table, name)
  currentTable = name
}

function useTableOfLook(name: string | undefined) {
  const table = name === undefined ? undefined : tables.get(name)
  if (!renderer || !name || !table || tablesOfLooks.has(name)) return
  ;(renderer as WithLooks).set_look_lut?.(table, name)
  tablesOfLooks.add(name)
}

function forgetTable(name: string) {
  tables.delete(name)
  if (name === currentTable) currentTable = null
  if (tablesOfLooks.delete(name)) (renderer as WithLooks | null)?.set_look_lut?.(null, name)
}

function readPixels(image: ImageBitmap, width: number, height: number, high = false): Uint8Array {
  const context = new OffscreenCanvas(width, height).getContext('2d')
  if (!context) throw new Error('Could not get OffscreenCanvas context')
  if (high) context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  return new Uint8Array(context.getImageData(0, 0, width, height).data.buffer)
}

// The last positives of the photo and of its draft, as most edits do not change them.
let positives = new Map<Uint8Array, { film: string; data: Uint8Array }>()

/** The renderer knows nothing about film, so scans are developed before. */
function developed(scan: Uint8Array, film: FilmState | undefined): Uint8Array {
  if (!film) return scan
  const key = JSON.stringify(film)
  const known = positives.get(scan)
  if (known?.film === key) return known.data
  const data = developFilm(scan, film)
  if (scan === sourceImage || scan === draftImage?.data) positives.set(scan, { film: key, data })
  return data
}

/**
 * Initializes the WASM module if not already initialized.
 */
async function initializeWasm() {
  if (!wasmInitPromise) {
    // Pass the resolved URL from Vite to init()
    // Updated to pass a configuration object to avoid deprecation warning
    wasmInitPromise = init({ module_or_path: wasmUrl }).then(() => {
      init_panic_hook()
    }) as Promise<void>
  }
  return wasmInitPromise
}

function answer(requestId: number, value: unknown, transfer: Transferable[] = []) {
  ctx.postMessage({ type: 'RESULT', payload: { requestId, value } }, transfer)
}

ctx.onmessage = async (e: MessageEvent) => {
  // A dedicated worker receives messages from its owner without a window origin or source.
  if (e.origin !== '' || e.source !== null || !e.isTrusted) return
  const msg = e.data
  try {
    switch (msg.type) {
      case 'PHONE':
        phone = new DraftSize((navigator as Navigator & { deviceMemory?: number }).deviceMemory)
        break
      case 'INIT': {
        // Dispose of existing renderer to avoid "Too many active WebGL contexts"
        if (renderer) {
          try {
            renderer.free()
          } catch (err) {
            console.warn('Failed to free previous renderer:', err)
          }
          renderer = null
          currentTable = null
          tablesOfLooks.clear()
        }

        await initializeWasm()

        // Reconstruct options from payload
        const backend = msg.payload.rendererOptions?.backend || 'auto'
        // Note: Types might mismatch slightly if not strictly typed, casting as any for safety
        const options = new RendererOptions(backend === 'auto' ? undefined : backend)

        renderer = QuickFixRenderer.init(options) as unknown as QuickFixRenderer
        if (renderer instanceof Promise) {
          renderer = await renderer
        }

        const response = {
          type: 'INIT_RESULT',
          payload: { success: true, backend: renderer!.backend },
        }
        ctx.postMessage(response)
        break
      }

      case 'SET_IMAGE': {
        const payload = msg.payload
        const newImage = payload.imageData
        const w = payload.width
        const h = payload.height

        draftImage = null
        positives = new Map()
        if (newImage instanceof ImageBitmap) {
          sourceImage = null
          try {
            const pixels = readPixels(newImage, w, h)
            const scale = (phone?.edge ?? 960) / Math.max(w, h)
            if (scale < 1) {
              const width = Math.max(1, Math.round(w * scale))
              const height = Math.max(1, Math.round(h * scale))
              draftImage = { data: readPixels(newImage, width, height), width, height }
            }
            sourceImage = pixels
          } finally {
            newImage.close()
          }
        } else {
          sourceImage = new Uint8Array(newImage)
        }
        sourceWidth = w
        sourceHeight = h
        // console.log("Worker: Image set", w, h);
        break
      }

      case 'REMOVE_THUMB':
        thumbnails.delete(msg.payload.id)
        break

      case 'RENDER': {
        if (!renderer) throw new Error('Renderer not initialized')

        const { requestId, imageData, adjustments, sourceId } = msg.payload
        let { width, height } = msg.payload

        if (requestId < latestRequestId) {
          return
        }
        latestRequestId = requestId

        const startTime = performance.now()

        let data: Uint8Array
        if (sourceId?.startsWith('thumb:')) {
          if (imageData) {
            try {
              thumbnails.set(sourceId, readPixels(imageData, width, height, true))
            } finally {
              imageData.close()
            }
          }
          const original = thumbnails.get(sourceId)
          if (!original) throw new Error('Thumbnail is no longer available')
          data = original
        } else if (imageData) {
          if (imageData instanceof ImageBitmap) {
            try {
              data = readPixels(imageData, width, height)
            } finally {
              imageData.close()
            }
          } else {
            data = new Uint8Array(imageData)
          }
        } else if (sourceId === DRAFT_SOURCE && draftImage) {
          ;({ data, width, height } = draftImage)
        } else if (sourceImage) {
          data = sourceImage
          if (width === 0 && height === 0) {
            width = sourceWidth
            height = sourceHeight
          }
        } else {
          throw new Error('No image data provided and no source image set')
        }

        await useTable(adjustments?.lut?.externalId)
        useTableOfLook(adjustments?.look?.adjustments?.lut?.externalId)
        const cpu = renderer
        const render = async (pixels: Uint8Array, w: number, h: number) => {
          const opts = new ProcessOptions()
          opts.returnImageBitmap = false
          const frame = await cpu.process_frame(pixels, w, h, adjustments, opts)
          try {
            return { data: frame.data, width: frame.width, height: frame.height }
          } finally {
            frame.free()
          }
        }
        const draft = phone && sourceId === DRAFT_SOURCE && draftImage
        const frame =
          draft && separateChannels(adjustments)
            ? {
                data: await tones.render(
                  data,
                  width,
                  height,
                  async (p, w, h) => (await render(p, w, h)).data
                ),
                width,
                height,
              }
            : await render(developed(data, adjustments?.film), width, height)
        const timing = performance.now() - startTime
        if (draft) phone?.observe(timing)
        if (requestId < latestRequestId) return
        const imageBitmap = frame.data.buffer
        ctx.postMessage(
          {
            type: 'FRAME_READY',
            payload: { requestId, imageBitmap, width: frame.width, height: frame.height, timing },
          },
          [imageBitmap]
        )
        break
      }

      case 'SET_TABLE': {
        const { name, data } = msg.payload
        const values = new Float32Array(data)
        tables.set(name, { data: values, size: Math.round(Math.cbrt(values.length / 3)) })
        break
      }

      case 'REMOVE_TABLE':
        forgetTable(msg.payload.name)
        break

      case 'SET_NAMED_IMAGE': {
        const { name, data, width, height } = msg.payload
        renderer?.set_image(name, new Uint8Array(data), width, height)
        break
      }

      case 'REMOVE_NAMED_IMAGE':
        renderer?.remove_image(msg.payload.name)
        break

      case 'LAYER_MASK': {
        const { requestId, adjustments, index, sourceId } = msg.payload
        if (!renderer || !sourceImage) throw new Error('No source image set')
        const source = (sourceId === DRAFT_SOURCE && draftImage) || {
          data: sourceImage,
          width: sourceWidth,
          height: sourceHeight,
        }
        const mask = renderer.layer_mask(
          developed(source.data, adjustments?.film),
          source.width,
          source.height,
          adjustments,
          index
        )
        const value = { data: mask.data, width: mask.width, height: mask.height }
        mask.free()
        answer(requestId, value, [value.data.buffer])
        break
      }

      case 'HEAL_SOURCE': {
        const { requestId, strokes } = msg.payload
        if (!sourceImage) throw new Error('No source image set')
        answer(requestId, find_heal_source(sourceImage, sourceWidth, sourceHeight, strokes) ?? null)
        break
      }

      case 'FIND_GUIDES': {
        const { requestId, mode, adjustments } = msg.payload
        const source =
          draftImage ??
          (sourceImage && { data: sourceImage, width: sourceWidth, height: sourceHeight })
        if (!source) throw new Error('No source image set')
        // Renderers before 0.8 do not have it.
        const find = Reflect.get(rendererModule, 'find_guides') as
          | undefined
          | ((
              data: Uint8Array,
              width: number,
              height: number,
              mode: string,
              adjustments: object
            ) => Guides | undefined)
        const { film, distortion } = adjustments ?? {}
        answer(
          requestId,
          find?.(
            developed(source.data, film),
            source.width,
            source.height,
            mode,
            distortion ? { distortion } : {}
          ) ?? null
        )
        break
      }

      case 'REFINE_MASK': {
        const { requestId, data, mask, width, height, radius } = msg.payload
        const value = refine_mask(new Uint8Array(data), new Uint8Array(mask), width, height, radius)
        answer(requestId, value, [value.buffer])
        break
      }

      case 'CANCEL':
        if (msg.payload.requestId > latestRequestId) {
          latestRequestId = msg.payload.requestId
        }
        break

      case 'DISPOSE':
        if (renderer) {
          renderer.free()
          renderer = null
        }
        ctx.close()
        break
    }
  } catch (err: any) {
    console.error('Worker Error:', err)
    const errorResponse = {
      type: 'ERROR',
      payload: {
        requestId: msg.payload?.requestId,
        error: err.toString(),
      },
    }
    ctx.postMessage(errorResponse)
  }
}
