import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@JoMe92/quickfix-renderer/quickfix_renderer.js', () => ({
  default: async () => undefined,
  init_panic_hook: () => undefined,
  RendererOptions: class {},
  ProcessOptions: class {},
  QuickFixRenderer: {
    init: () => ({
      process_frame: (data: Uint8Array, width: number, height: number) => ({
        data: data.slice(),
        width,
        height,
        free: () => undefined,
      }),
    }),
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('reads each thumbnail once, releases it and never falls back to the main photo', async () => {
  const postMessage = vi.fn()
  const port = { postMessage, onmessage: async (_event: unknown) => {} }
  const owner = { origin: '', source: null, isTrusted: true }
  const receive = (type: string, payload: object) =>
    port.onmessage({ ...owner, data: { type, payload } })
  class Bitmap {
    close = vi.fn()
  }
  const tile = new Bitmap()
  const drawImage = vi.fn()
  vi.stubGlobal('self', port)
  vi.stubGlobal('ImageBitmap', Bitmap)
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({
        drawImage,
        getImageData: () => ({ data: new Uint8ClampedArray([77, 0, 0, 255]) }),
      })
    }
  )
  await import('../worker')
  await port.onmessage({ ...owner, isTrusted: false, data: { type: 'INIT', payload: {} } })
  expect(postMessage).not.toHaveBeenCalled()
  await receive('INIT', {})
  await receive('SET_IMAGE', {
    width: 1,
    height: 1,
    imageData: new Uint8Array([33, 0, 0, 255]).buffer,
  })
  const render = async (requestId: number, sourceId?: string, imageData?: Bitmap) => {
    await receive('RENDER', {
      requestId,
      sourceId,
      imageData,
      width: 1,
      height: 1,
      adjustments: {},
    })
    return postMessage.mock.calls.at(-1)![0]
  }
  expect(new Uint8Array((await render(1, 'thumb:1', tile)).payload.imageBitmap)[0]).toBe(77)
  expect(new Uint8Array((await render(2, 'thumb:1')).payload.imageBitmap)[0]).toBe(77)
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(tile, 0, 0, 1, 1)
  expect(tile.close).toHaveBeenCalledTimes(1)
  await receive('REMOVE_THUMB', { id: 'thumb:1' })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  expect(await render(3, 'thumb:1')).toMatchObject({ type: 'ERROR', payload: { requestId: 3 } })
  expect(new Uint8Array((await render(4)).payload.imageBitmap)[0]).toBe(33)
})
