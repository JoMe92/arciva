/**
 * Web Worker entry point for the Quick Fix Renderer.
 * Manages the WASM renderer instance and handles messages from the main thread.
 * 
 * REWRITTEN LOCALLY TO FIX WASM LOADING PATH
 */
import init, { QuickFixRenderer, init_panic_hook, RendererOptions, ProcessOptions, find_heal_source, refine_mask } from '@JoMe92/quickfix-renderer/quickfix_renderer.js';
import * as rendererModule from '@JoMe92/quickfix-renderer/quickfix_renderer.js';
import wasmUrl from '@JoMe92/quickfix-renderer/quickfix_renderer_bg.wasm?url';

import { developFilm } from '../film/develop';
import type { FilmState } from '../film/types';
import type { Guides } from '../perspective/geometry';

const ctx = self as any;
let renderer: QuickFixRenderer | null = null;
let wasmInitPromise: Promise<void> | null = null;

// Track the latest request ID to implement cancellation/superseding
let latestRequestId = 0;
// Store source image data to avoid re-transferring on every render
let sourceImage: Uint8Array | null = null;
let sourceWidth = 0;
let sourceHeight = 0;

// A smaller copy for renders while a slider moves
const DRAFT_SOURCE = 'draft';
const DRAFT_EDGE = 960;
let draftImage: { data: Uint8Array; width: number; height: number } | null = null;

// Lookup tables by the name of their content. The renderer also keeps a copy of each one it
// was given, until it is freed itself. Removing a table here does not free that.
const tables = new Map<string, { data: Float32Array; size: number }>();
let currentTable: string | null = null;

async function useTable(name: string | undefined) {
    const table = name === undefined ? undefined : tables.get(name);
    if (!renderer || !name || !table || name === currentTable) return;
    await renderer.set_lut(table, name);
    currentTable = name;
}

function readPixels(image: ImageBitmap, width: number, height: number): Uint8Array {
    const context = new OffscreenCanvas(width, height).getContext('2d');
    if (!context) throw new Error("Could not get OffscreenCanvas context");
    context.drawImage(image, 0, 0, width, height);
    return new Uint8Array(context.getImageData(0, 0, width, height).data.buffer);
}

// The last positives of the photo and of its draft, as most edits do not change them.
let positives = new Map<Uint8Array, { film: string; data: Uint8Array }>();

/** The renderer knows nothing about film, so scans are developed before. */
function developed(scan: Uint8Array, film: FilmState | undefined): Uint8Array {
    if (!film) return scan;
    const key = JSON.stringify(film);
    const known = positives.get(scan);
    if (known?.film === key) return known.data;
    const data = developFilm(scan, film);
    if (scan === sourceImage || scan === draftImage?.data) positives.set(scan, { film: key, data });
    return data;
}

/**
 * Initializes the WASM module if not already initialized.
 */
async function initializeWasm() {
    if (!wasmInitPromise) {
        // Pass the resolved URL from Vite to init()
        // Updated to pass a configuration object to avoid deprecation warning
        wasmInitPromise = init({ module_or_path: wasmUrl }).then(() => {
            init_panic_hook();
        }) as Promise<void>;
    }
    return wasmInitPromise;
}

function answer(requestId: number, value: unknown, transfer: Transferable[] = []) {
    ctx.postMessage({ type: 'RESULT', payload: { requestId, value } }, transfer);
}

ctx.onmessage = async (e: MessageEvent) => {
    const msg = e.data;
    try {
        switch (msg.type) {
            case 'INIT': {
                // Dispose of existing renderer to avoid "Too many active WebGL contexts"
                if (renderer) {
                    try {
                        renderer.free();
                    } catch (err) {
                        console.warn('Failed to free previous renderer:', err);
                    }
                    renderer = null;
                    currentTable = null;
                }

                await initializeWasm();

                // Reconstruct options from payload
                const backend = msg.payload.rendererOptions?.backend || 'auto';
                // Note: Types might mismatch slightly if not strictly typed, casting as any for safety
                const options = new RendererOptions(backend === 'auto' ? undefined : backend);

                renderer = QuickFixRenderer.init(options) as unknown as QuickFixRenderer;
                if (renderer instanceof Promise) {
                    renderer = await renderer;
                }

                const response = {
                    type: 'INIT_RESULT',
                    payload: { success: true, backend: renderer!.backend }
                };
                ctx.postMessage(response);
                break;
            }

            case 'SET_IMAGE': {
                const payload = msg.payload
                const newImage = payload.imageData;
                const w = payload.width;
                const h = payload.height;

                draftImage = null;
                positives = new Map();
                if (newImage instanceof ImageBitmap) {
                    sourceImage = readPixels(newImage, w, h);
                    const scale = DRAFT_EDGE / Math.max(w, h);
                    if (scale < 1) {
                        const width = Math.max(1, Math.round(w * scale));
                        const height = Math.max(1, Math.round(h * scale));
                        draftImage = { data: readPixels(newImage, width, height), width, height };
                    }
                    newImage.close();
                }
                else {
                    sourceImage = new Uint8Array(newImage);
                }
                sourceWidth = w;
                sourceHeight = h;
                // console.log("Worker: Image set", w, h);
                break;
            }

            case 'RENDER': {
                if (!renderer)
                    throw new Error("Renderer not initialized");

                const { requestId, imageData, adjustments, sourceId } = msg.payload;
                let { width, height } = msg.payload;

                if (requestId < latestRequestId) {
                    return;
                }
                latestRequestId = requestId;

                const startTime = performance.now();

                // Initialize process options
                // If we have new image data, we don't set a source ID (unless we want to cache it now? 
                // The protocol seems to imply SET_IMAGE is distinct).
                // But wait, the client.ts likely calls SET_IMAGE separately.
                // Actually, let's keep the manual caching or switch to renderer caching?
                // The new renderer supports `sourceId` in options. If provided, it uses cached image. 
                // If imageData is provided AND sourceId is set, it caches that data.

                // Let's adopt the new pattern:
                // If SET_IMAGE comes, we can just call process_frame with empty adjustments but setting sourceId.
                // Or we can keep a local cache if the renderer one is complex.
                // Inspecting the types: `sourceId` is on `ProcessOptions`.

                // Let's try to stick to the existing message structure but use the renderer features.

                let data: Uint8Array = new Uint8Array(0); // Dummy default
                let processOptsPtr: ProcessOptions | undefined;

                if (imageData) {
                    // Stateless render with specific image data
                    if (imageData instanceof ImageBitmap) {
                        const osc = new OffscreenCanvas(width, height);
                        const osCtx = osc.getContext('2d');
                        if (!osCtx) throw new Error("Could not get OffscreenCanvas context");
                        osCtx.drawImage(imageData, 0, 0);
                        const id = osCtx.getImageData(0, 0, width, height);
                        data = new Uint8Array(id.data.buffer);
                    } else {
                        data = new Uint8Array(imageData);
                    }
                } else if (sourceId === DRAFT_SOURCE && draftImage) {
                    ({ data, width, height } = draftImage);
                } else if (sourceImage) {
                    // Use locally cached source image
                    // Note: We are keeping the local cache for now to ensure stability 
                    // while transitioning, as the renderer's internal cache behavior 
                    // isn't fully visible here without deeper diving into `quickfix_renderer.js`.
                    // However, passing `sourceId` to `process_frame` is how we *should* do it.
                    // But for this step, let's just make it work with v0.3.0 which might require ProcessOptions.
                    data = sourceImage;
                    if (width === 0 && height === 0) {
                        width = sourceWidth;
                        height = sourceHeight;
                    }
                } else {
                    throw new Error("No image data provided and no source image set");
                }

                // Create ProcessOptions if needed (it is now optional in v0.3.0 but good to be explicit)
                const procOpts = new ProcessOptions();
                procOpts.returnImageBitmap = false; // We handle conversion here for now
                // procOpts.sourceId = ... (if we were using renderer caching)

                await useTable(adjustments?.lut?.externalId);
                const result = renderer.process_frame(developed(data, adjustments?.film), width, height, adjustments, procOpts);
                const finalResult = (result instanceof Promise) ? await result : result;

                // procOpts.free(); // ProcessOptions is consumed by process_frame in v0.3.0

                const endTime = performance.now();

                // Check cancellation again
                if (requestId < latestRequestId) {
                    finalResult.free();
                    return;
                }

                if (finalResult.width === 0 || finalResult.height === 0) {
                    console.error("Worker: Render returned invalid dimensions", finalResult.width, finalResult.height);
                    // throw new Error("Render returned invalid dimensions");
                    // We might want to continue to see what happens, or fail hard.
                }

                const resultData = finalResult.data; // Uint8Array
                const resultBuffer = resultData.buffer; // Ensure ArrayBuffer

                // Copy buffer because resultData is a view into WASM memory which might be invalidated eventually?
                // Wait, `getArrayU8FromWasm0` creates a subarray. `.slice()` in `get data()` creates a copy.
                // line 368: `return getArrayU8FromWasm0(ret[0], ret[1]).slice();`
                // So it is already a copy. Safe to transfer.

                const frameResponse = {
                    type: 'FRAME_READY',
                    payload: {
                        requestId,
                        imageBitmap: resultBuffer,
                        width: finalResult.width,
                        height: finalResult.height,
                        timing: endTime - startTime
                    }
                };

                // Transfer the buffer
                ctx.postMessage(frameResponse, [resultBuffer]);
                finalResult.free();
                break;
            }

            case 'SET_TABLE': {
                const { name, data } = msg.payload;
                const values = new Float32Array(data);
                tables.set(name, { data: values, size: Math.round(Math.cbrt(values.length / 3)) });
                break;
            }

            case 'REMOVE_TABLE':
                tables.delete(msg.payload.name);
                break;

            case 'SET_NAMED_IMAGE': {
                const { name, data, width, height } = msg.payload;
                renderer?.set_image(name, new Uint8Array(data), width, height);
                break;
            }

            case 'REMOVE_NAMED_IMAGE':
                renderer?.remove_image(msg.payload.name);
                break;

            case 'LAYER_MASK': {
                const { requestId, adjustments, index, sourceId } = msg.payload;
                if (!renderer || !sourceImage) throw new Error("No source image set");
                const source = (sourceId === DRAFT_SOURCE && draftImage) ||
                    { data: sourceImage, width: sourceWidth, height: sourceHeight };
                const mask = renderer.layer_mask(developed(source.data, adjustments?.film), source.width, source.height, adjustments, index);
                const value = { data: mask.data, width: mask.width, height: mask.height };
                mask.free();
                answer(requestId, value, [value.data.buffer]);
                break;
            }

            case 'HEAL_SOURCE': {
                const { requestId, strokes } = msg.payload;
                if (!sourceImage) throw new Error("No source image set");
                answer(requestId, find_heal_source(sourceImage, sourceWidth, sourceHeight, strokes) ?? null);
                break;
            }

            case 'FIND_GUIDES': {
                const { requestId, mode, adjustments } = msg.payload;
                const source = draftImage ?? (sourceImage && { data: sourceImage, width: sourceWidth, height: sourceHeight });
                if (!source) throw new Error("No source image set");
                // Renderers before 0.8 do not have it.
                const find = Reflect.get(rendererModule, 'find_guides') as undefined |
                    ((data: Uint8Array, width: number, height: number, mode: string, adjustments: object) => Guides | undefined);
                const { film, distortion } = adjustments ?? {};
                answer(requestId, find?.(developed(source.data, film), source.width, source.height, mode, distortion ? { distortion } : {}) ?? null);
                break;
            }

            case 'REFINE_MASK': {
                const { requestId, data, mask, width, height, radius } = msg.payload;
                const value = refine_mask(new Uint8Array(data), new Uint8Array(mask), width, height, radius);
                answer(requestId, value, [value.buffer]);
                break;
            }

            case 'CANCEL':
                if (msg.payload.requestId > latestRequestId) {
                    latestRequestId = msg.payload.requestId;
                }
                break;

            case 'DISPOSE':
                if (renderer) {
                    renderer.free();
                    renderer = null;
                }
                ctx.close();
                break;
        }
    }
    catch (err: any) {
        console.error("Worker Error:", err);
        const errorResponse = {
            type: 'ERROR',
            payload: {
                requestId: msg.payload?.requestId,
                error: err.toString()
            }
        };
        ctx.postMessage(errorResponse);
    }
};
