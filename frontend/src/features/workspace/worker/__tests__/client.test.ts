import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const worker = vi.hoisted(() => ({
  source: '',
  start: vi.fn(),
  calls: [] as unknown[][],
  messages: vi.fn(),
  images: vi.fn(),
}))

vi.mock('../worker?worker', () => ({
  default: class {
    constructor() {
      worker.start()
    }
    postMessage = (message: { type: string }, transfer?: ArrayBuffer[]) => {
      worker.messages(message.type)
      for (const data of transfer ?? []) structuredClone(data, { transfer: [data] })
    }
  },
}))
vi.mock('../../../../shared/png', () => ({
  decodePng: async (data: ArrayBuffer) => ({ data: new Uint8Array(data), width: 1, height: 1 }),
}))
vi.mock('@JoMe92/quickfix-renderer/client.js', () => ({
  QuickFixClient: class {
    init = async () => undefined
    dispose = () => undefined
    setImage = async (bitmap: { url?: string }) => {
      worker.source = bitmap.url ?? 'blank'
    }
    removeNamedImage = () => undefined
    setNamedImage = (name: string, data: ArrayBuffer) => {
      worker.images(name, data.byteLength)
      structuredClone(data, { transfer: [data] })
    }
    render = async (...call: unknown[]) => {
      worker.calls.push(call)
      return {
        imageBitmap: new Uint8ClampedArray([worker.source.charCodeAt(0), 0, 0, 255]).buffer,
        width: 1,
        height: 1,
      }
    }
  },
}))

import { registerOpenPhoto } from '../previewMemory'
import { loadPhoto, renderPhoto, renderPixels, warmUpRenderer } from '../client'

describe('renderPhoto', () => {
  let finishFetch: Record<string, () => void>

  beforeEach(() => {
    finishFetch = {}
    worker.messages.mockClear()
    worker.images.mockClear()
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(public data: Uint8ClampedArray) {}
      }
    )
    vi.stubGlobal('createImageBitmap', async (url: string) => ({
      url,
      width: 1,
      height: 1,
      close: vi.fn(),
    }))
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((resolve, reject) => {
            finishFetch[url] = () =>
              resolve({
                ok: true,
                blob: async () => url,
                arrayBuffer: async () => new ArrayBuffer(4),
              })
            signal.addEventListener('abort', () => reject(signal.reason))
          })
      )
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('does not start a file read when the worker cannot be constructed', async () => {
    worker.start.mockImplementationOnce(() => {
      throw new Error('No worker')
    })
    const source = { url: 'Blocked', assetId: 'photo' }
    await expect(loadPhoto(source, new AbortController().signal)).rejects.toThrow('No worker')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('never renders a photo that was left while it was loading', async () => {
    const left = new AbortController()
    const a = renderPhoto({ url: 'A', assetId: 'photo' }, {}, left.signal)
    const b = renderPhoto({ url: 'B', assetId: 'photo' }, {}, new AbortController().signal)
    const aResult = expect(a).rejects.toThrow()
    await vi.waitFor(() => expect(finishFetch.A).toBeDefined())
    left.abort()
    await aResult
    await vi.waitFor(() => expect(finishFetch.B).toBeDefined())
    finishFetch.B()
    expect((await b).data[0]).toBe('B'.charCodeAt(0))
  })

  it('shows the active photo while a tile still waits for a mask', async () => {
    const left = new AbortController()
    const tile = renderPixels(
      { data: new Uint8ClampedArray(4), width: 1, height: 1 } as ImageData,
      'tile',
      { retouch: [{ image: 'slow-mask' }] } as never,
      left.signal
    )
    const stopped = expect(tile).rejects.toThrow()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    const photo = renderPhoto({ url: 'Open', assetId: 'active' }, {}, new AbortController().signal)
    try {
      await vi.waitFor(() => expect(finishFetch.Open).toBeDefined())
      finishFetch.Open()
      expect((await photo).data[0]).toBe('O'.charCodeAt(0))
    } finally {
      left.abort()
      await stopped
    }
  })

  it('shares each input until transfer and fetches all three again for another account', async () => {
    const source = { url: 'Shared', assetId: 'same', account: 'one' }
    const edits = {
      retouch: [{ image: 'patch' }],
      lut: { externalId: 'table' },
      look: { adjustments: { lut: { externalId: 'table' } } },
    } as never
    const signal = new AbortController().signal
    const leave = new AbortController()
    const first = renderPhoto(source, edits, leave.signal, true)
    const second = renderPhoto(source, edits, signal)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
    leave.abort()
    await expect(first).rejects.toThrow()
    Object.values(finishFetch).forEach((finish) => finish())
    await second
    await renderPhoto(source, edits, signal)
    expect(worker.images.mock.calls).toEqual([['patch', 4]])
    expect(worker.messages.mock.calls).toEqual([['SET_TABLE']])
    expect(fetch).toHaveBeenCalledTimes(3)
    const other = renderPhoto({ ...source, account: 'two' }, edits, signal)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(6))
    Object.values(finishFetch).forEach((finish) => finish())
    await other
    expect(worker.images.mock.calls).toEqual([
      ['patch', 4],
      ['patch', 4],
    ])
    expect(worker.messages.mock.calls).toEqual([['SET_TABLE'], ['REMOVE_TABLE'], ['SET_TABLE']])
  })

  it('rechecks the source and patch evicted while waiting for a look table', async () => {
    const signal = new AbortController().signal
    const source = { url: 'Original', assetId: 'original' }
    const retouch = [{ image: 'return' }]
    const initial = renderPhoto(source, { retouch } as never, signal)
    await vi.waitFor(() => expect(Object.keys(finishFetch)).toHaveLength(2))
    Object.values(finishFetch).forEach((finish) => finish())
    await initial
    finishFetch = {}
    const waiting = renderPhoto(
      source,
      { retouch, look: { adjustments: { lut: { externalId: 'later' } } } } as never,
      signal
    )
    await vi.waitFor(() => expect(Object.keys(finishFetch)).toHaveLength(1))
    const [table] = Object.values(finishFetch)
    const other = renderPhoto({ url: 'New', assetId: 'new' }, {}, signal)
    await vi.waitFor(() => expect(finishFetch.New).toBeDefined())
    finishFetch.New()
    expect((await other).data[0]).toBe('N'.charCodeAt(0))
    finishFetch = {}
    table()
    await vi.waitFor(() => expect(Object.keys(finishFetch)).toHaveLength(2))
    Object.values(finishFetch).forEach((finish) => finish())
    expect((await waiting).data[0]).toBe('O'.charCodeAt(0))
    expect(worker.images.mock.calls).toEqual([
      ['return', 4],
      ['return', 4],
    ])
  })

  it('lets tools reuse only a matching open photo and drops its account when the view leaves', async () => {
    const source = { url: 'Tools', assetId: 'tools' }
    const signal = new AbortController().signal
    const open = { ...source, account: 'viewer' }
    const leave = registerOpenPhoto(open)
    try {
      const first = renderPhoto(open, {}, signal)
      await vi.waitFor(() => expect(finishFetch.Tools).toBeDefined())
      finishFetch.Tools()
      await first
      await loadPhoto(source, signal)
      expect(fetch).toHaveBeenCalledTimes(1)
    } finally {
      leave()
    }
    const again = loadPhoto(source, signal)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    finishFetch.Tools()
    await again
  })

  it('reloads the source after another caller replaced it', async () => {
    const signal = new AbortController().signal
    for (const url of ['C', 'D', 'C']) {
      delete finishFetch[url]
      const render = renderPhoto({ url, assetId: 'photo' }, {}, signal)
      await vi.waitFor(() => expect(finishFetch[url]).toBeDefined())
      finishFetch[url]()
      expect((await render).data[0]).toBe(url.charCodeAt(0))
    }
  })

  it('renders a photo that was loaded ahead without loading it again', async () => {
    const signal = new AbortController().signal
    const loaded = loadPhoto({ url: 'E', assetId: 'photo' }, signal)
    await vi.waitFor(() => expect(finishFetch.E).toBeDefined())
    finishFetch.E()
    await loaded
    const render = await renderPhoto({ url: 'E', assetId: 'photo' }, {}, signal)
    expect(render.data[0]).toBe('E'.charCodeAt(0))
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('needs few patterns of grain while a slider moves, and has the exact values after it', async () => {
    const signal = new AbortController().signal
    const last = async (grain: object, draft: boolean) => {
      const photo = renderPhoto({ url: 'F', assetId: 'photo' }, { grain } as never, signal, draft)
      await vi.waitFor(() => expect(finishFetch.F).toBeDefined())
      finishFetch.F()
      await photo
      return (worker.calls.at(-1)![3] as { grain: object }).grain
    }
    const film = { amount: 0.43, size: 'medium', profile: 'slide-50', scale: 1.13, roughness: 0.48 }
    expect(await last(film, true)).toEqual({ ...film, scale: 1.15, roughness: 0.5 })
    expect(await last(film, false)).toEqual(film)
    // Without values of its own, a film keeps those that it has, and simple grain has none.
    const plain = { amount: 0.4, size: 'medium', profile: 'slide-50' }
    expect(await last(plain, true)).toEqual(plain)
    expect(await last({ amount: 0.43, size: 'fine' }, true)).toEqual({ amount: 0.43, size: 'fine' })
  })

  it('starts ahead without getting in the way of the first photo', async () => {
    vi.resetModules()
    const fresh = await import('../client')
    vi.useFakeTimers()
    fresh.warmUpRenderer()
    vi.advanceTimersByTime(1000)
    vi.useRealTimers()
    const photo = fresh.renderPhoto(
      { url: 'C', assetId: 'photo' },
      {},
      new AbortController().signal
    )
    await vi.waitFor(() => expect(finishFetch.C).toBeDefined())
    await vi.waitFor(() => expect(worker.source).toBe('blank'))
    finishFetch.C()
    expect((await photo).data[0]).toBe('C'.charCodeAt(0))
  })

  it('does not start if the project is left at once', () => {
    vi.useFakeTimers()
    warmUpRenderer()()
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })
})
