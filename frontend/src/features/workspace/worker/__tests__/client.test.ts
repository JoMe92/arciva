import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const worker = vi.hoisted(() => ({ source: '' }))

vi.mock('../worker?worker', () => ({ default: class {} }))
vi.mock('@JoMe92/quickfix-renderer/client.js', () => ({
  QuickFixClient: class {
    init = async () => undefined
    dispose = () => undefined
    setImage = async (bitmap: { url?: string }) => {
      worker.source = bitmap.url ?? 'blank'
    }
    render = async () => ({
      imageBitmap: new Uint8ClampedArray([worker.source.charCodeAt(0), 0, 0, 255]).buffer,
      width: 1,
      height: 1,
    })
  },
}))

import { loadPhoto, renderPhoto, warmUpRenderer } from '../client'

describe('renderPhoto', () => {
  let finishFetch: Record<string, () => void>

  beforeEach(() => {
    finishFetch = {}
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(public data: Uint8ClampedArray) {}
      }
    )
    vi.stubGlobal('createImageBitmap', async (url: string) => ({ url, width: 1, height: 1 }))
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((resolve, reject) => {
            finishFetch[url] = () => resolve({ ok: true, blob: async () => url })
            signal.addEventListener('abort', () => reject(signal.reason))
          })
      )
    )
  })
  afterEach(() => vi.unstubAllGlobals())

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

  it('starts ahead without getting in the way of the first photo', async () => {
    vi.resetModules()
    const fresh = await import('../client')
    vi.useFakeTimers()
    fresh.warmUpRenderer()
    vi.advanceTimersByTime(1000)
    vi.useRealTimers()
    const photo = fresh.renderPhoto({ url: 'C', assetId: 'photo' }, {}, new AbortController().signal)
    await vi.waitFor(() => expect(finishFetch.C).toBeDefined())
    expect(worker.source).toBe('blank')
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
