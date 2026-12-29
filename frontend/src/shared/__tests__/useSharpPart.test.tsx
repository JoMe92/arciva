import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPhotoPart } from '../api/assets'
import { noteMobileData, resetMobileData } from '../mobileData'
import { onPixels, useSharpPart, withMargin } from '../hooks/useSharpPart'

vi.mock('../api/assets', () => ({ fetchPhotoPart: vi.fn() }))

const usual = {
  assetId: 'a',
  previewUrl: '/a.jpg',
  previewWidth: 2048,
  adjustments: null as object | null,
  visible: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
  photoWidth: 5000,
  photoHeight: 3333,
  enabled: true,
}
const settle = () => act(() => vi.advanceTimersByTimeAsync(200))

describe('useSharpPart', () => {
  const fetchPart = vi.mocked(fetchPhotoPart)
  const revoke = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    fetchPart.mockReset().mockResolvedValue(new Blob(['x']))
    revoke.mockReset()
    let count = 0
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => `blob:${++count}`, revokeObjectURL: revoke })
    )
    vi.stubGlobal(
      'Image',
      class {
        src = ''
        decode = () => Promise.resolve()
      }
    )
  })
  afterEach(() => {
    vi.useRealTimers()
    resetMobileData()
    vi.unstubAllGlobals()
  })

  it('measures only a committed detail, including the wait after the last movement', async () => {
    const measure = vi.fn()
    const clearMeasures = vi.fn()
    const start = Date.now()
    vi.stubGlobal('performance', { measure, clearMeasures, now: () => Date.now() - start })
    const { rerender } = renderHook((props) => useSharpPart(props), { initialProps: usual })
    await act(() => vi.advanceTimersByTimeAsync(80))
    rerender({ ...usual, visible: { ...usual.visible, x: 0.6 } })
    await settle()
    expect(measure).toHaveBeenCalledOnce()
    expect(clearMeasures).toHaveBeenCalledWith('arciva.zoom.detail')
    expect(measure).toHaveBeenCalledWith('arciva.zoom.detail', { start: 80 })
    rerender({ ...usual, enabled: false })
    expect(measure).toHaveBeenCalledOnce()
  })

  it('loads more than is visible, but never more than the photo', () => {
    const inside = withMargin({ x: 0.4, y: 0.4, width: 0.2, height: 0.2 })
    expect(inside.x).toBeCloseTo(0.39)
    expect(inside.width).toBeCloseTo(0.22)
    const corner = withMargin({ x: 0, y: 0.9, width: 0.2, height: 0.1 })
    expect(corner.x).toBe(0)
    expect(corner.y + corner.height).toBeCloseTo(1)
  })

  it('keeps the first 1:1 request small, then prepares the direction of a pan', async () => {
    const photo = { ...usual, photoWidth: 11520, photoHeight: 8640, fullWidth: 11520 }
    const at = (left: number) => ({
      ...photo,
      visible: { x: left / 11520, y: 3780 / 8640, width: 1920 / 11520, height: 1080 / 8640 },
    })
    const { result, rerender } = renderHook((props) => useSharpPart(props), {
      initialProps: at(4800),
    })
    await settle()
    expect(result.current!.width * 11520).toBeCloseTo(2112)
    expect(result.current!.height * 8640).toBeCloseTo(1188)
    rerender(at(5000))
    await settle()
    expect(result.current!.width * 11520).toBeCloseTo(2688)
    expect(result.current!.height * 8640).toBeCloseTo(1188)
    // 600 pixels further are sharp already, but a jump gets the small border again.
    rerender(at(5600))
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(2)
    rerender(at(2000))
    await settle()
    expect(result.current!.width * 11520).toBeCloseTo(2112)
    rerender(at(1800))
    await settle()
    expect(result.current!.x * 11520).toBeCloseTo(1800 - 672)
  })

  it('limits the reserve on a slow connection and releases it on zoom out', async () => {
    vi.stubGlobal('navigator', { connection: { effectiveType: '3g' } })
    const { result, rerender } = renderHook((props) => useSharpPart(props), { initialProps: usual })
    await settle()
    rerender({ ...usual, visible: { ...usual.visible, y: 0.45 } })
    await settle()
    expect(result.current!.height).toBeCloseTo(0.25)
    expect(result.current!.width).toBeCloseTo(0.22)
    rerender({ ...usual, enabled: false })
    expect(result.current).toBeNull()
    expect(revoke).toHaveBeenCalledWith('blob:2')
  })

  it.each([
    ['3g', 6, 16_765_056],
    ['4g', 4, 12_089_088],
  ] as const)(
    'limits the pixels across a whole pan on %s',
    async (effectiveType, requests, pixels) => {
      vi.stubGlobal('navigator', { connection: { effectiveType } })
      const at = (left: number) => ({
        ...usual,
        photoWidth: 11520,
        photoHeight: 8640,
        visible: { x: left / 11520, y: 3780 / 8640, width: 1920 / 11520, height: 1080 / 8640 },
      })
      const { result, rerender } = renderHook((props) => useSharpPart(props), {
        initialProps: at(3600),
      })
      for (let left = 3600; left <= 5600; left += 100) {
        rerender(at(left))
        await settle()
        const part = result.current!
        expect(Math.round(part.x * 11520)).toBeLessThanOrEqual(left)
        expect(Math.round((part.x + part.width) * 11520)).toBeGreaterThanOrEqual(left + 1920)
      }
      expect(fetchPart).toHaveBeenCalledTimes(requests)
      const total = fetchPart.mock.calls.reduce(
        (sum, [, part]) => sum + Math.round(part.width * 11520) * Math.round(part.height * 8640),
        0
      )
      expect(total).toBe(pixels)
    }
  )

  it('cuts parts between two pixels of the photo', () => {
    const part = onPixels({ x: 0.3334, y: 0.1, width: 0.25, height: 0.95 }, 3840, 2560)
    for (const value of [part.x * 3840, part.width * 3840, part.y * 2560])
      expect(Math.abs(value - Math.round(value))).toBeLessThan(1e-6)
    expect(part.x).toBeLessThanOrEqual(0.3334)
    expect(part.x + part.width).toBeGreaterThanOrEqual(0.5834)
    expect(part.y + part.height).toBeCloseTo(1)
  })

  it('has the pixels of 100 % itself, and no part of another zoom', async () => {
    const real = { ...usual, fullWidth: 5000, photoWidth: 4900, photoHeight: 3266 }
    const { rerender } = renderHook((props) => useSharpPart(props), { initialProps: real })
    await settle()
    rerender({ ...real, photoWidth: 5000, photoHeight: 3333 })
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(2)
    expect(fetchPart.mock.calls[1][1]).toMatchObject({ photo_width: 5000 })
    // Beyond that, the photo has no more of them.
    rerender({ ...real, photoWidth: 9000, photoHeight: 6000 })
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(2)
  })

  it('is sharp while a slider rests that is held, and stays so when it is released', async () => {
    const slide = { ...usual, held: true, adjustments: { size: 1 } }
    const { result, rerender } = renderHook((props) => useSharpPart(props), {
      initialProps: { ...slide, held: false, adjustments: { size: 0 } },
    })
    await settle()
    for (const size of [1, 2, 3]) {
      rerender({ ...slide, adjustments: { size } })
      expect(result.current).toBeNull()
      await settle()
    }
    // Not for each movement.
    expect(fetchPart).toHaveBeenCalledTimes(1)
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(2)
    expect(fetchPart.mock.calls[1][1]).toMatchObject({ adjustments: { size: 3 } })
    const { url } = result.current!
    rerender({ ...slide, held: false, adjustments: { size: 3 } })
    await settle()
    expect(result.current!.url).toBe(url)
    expect(fetchPart).toHaveBeenCalledTimes(2)

    // Released while the part is on its way.
    let arrive = (_: Blob) => {}
    fetchPart.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)))
    rerender({ ...slide, adjustments: { size: 4 } })
    await settle()
    await settle()
    rerender({ ...slide, held: false, adjustments: { size: 4 } })
    await act(async () => arrive(new Blob(['x'])))
    await settle()
    expect(result.current).not.toBeNull()
    expect(fetchPart).toHaveBeenCalledTimes(3)
  })

  it('takes a preview that is a little too small only below 100 %', async () => {
    const photo = { ...usual, fullWidth: 2200, photoWidth: 2150, photoHeight: 1433 }
    const { rerender } = renderHook((props) => useSharpPart(props), { initialProps: photo })
    await settle()
    expect(fetchPart).not.toHaveBeenCalled()
    rerender({ ...photo, photoWidth: 2200, photoHeight: 1466 })
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(1)
  })

  it('asks for nothing while the preview has enough pixels', async () => {
    const { result } = renderHook(() => useSharpPart({ ...usual, photoWidth: 2100 }))
    await settle()
    expect(fetchPart).not.toHaveBeenCalled()
    expect(result.current).toBeNull()
  })

  it('loads no part of an original while mobile data is saved', async () => {
    noteMobileData({
      network: 'metered',
      saver: false,
      choice: 'lists',
      limitBytes: 0,
      state: 'saving',
      reason: 'metered',
      used: { total: 0, pictures: 0, uploads: 0 },
      allowed: null,
    })
    renderHook(() => useSharpPart(usual))
    await settle()
    expect(fetchPart).not.toHaveBeenCalled()
    const loadPart = vi
      .fn<typeof fetchPhotoPart>()
      .mockResolvedValueOnce(new Blob(['local']))
      .mockRejectedValue(new Error('missing'))
    const { result, rerender } = renderHook((props) => useSharpPart({ ...props, loadPart }), {
      initialProps: usual,
    })
    await settle()
    expect(result.current?.url).toBe('blob:1')
    expect(loadPart).toHaveBeenCalledWith(
      'a',
      expect.objectContaining({ photo_width: 5000 }),
      expect.any(AbortSignal)
    )
    rerender({ ...usual, assetId: 'b' })
    await settle()
    expect(result.current).toBeNull()
    expect(fetchPart).not.toHaveBeenCalled()
  })

  it.each([
    [1440, 3200],
    [2048, 2560],
  ])('keeps the visible %i by %i pixels inside the phone budget', async (w, h) => {
    const loadPart = vi.fn<typeof fetchPhotoPart>().mockResolvedValue(new Blob(['local']))
    const photoWidth = 8640
    const photoHeight = 11520
    const visible = { x: 0.25, y: 0.25, width: w / photoWidth, height: h / photoHeight }
    renderHook(() => useSharpPart({ ...usual, loadPart, photoWidth, photoHeight, visible }))
    await settle()
    const [, part] = loadPart.mock.calls[0]
    expect(part.photo_width).toBe(photoWidth)
    expect(part.x).toBeLessThanOrEqual(visible.x)
    expect(part.y).toBeLessThanOrEqual(visible.y)
    expect(part.x + part.width).toBeGreaterThanOrEqual(visible.x + visible.width)
    expect(part.y + part.height).toBeGreaterThanOrEqual(visible.y + visible.height)
    const pixels = Math.round(photoWidth * part.width) * Math.round(photoHeight * part.height)
    expect(pixels).toBeLessThanOrEqual(5 * 1024 ** 2)
  })

  it('drops a late reply from the phone and never sends it to the server', async () => {
    let finish!: (file: Blob) => void
    const loadPart = vi
      .fn<typeof fetchPhotoPart>()
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockRejectedValue(new Error('unsupported'))
    const { result, rerender } = renderHook((props) => useSharpPart({ ...props, loadPart }), {
      initialProps: usual,
    })
    await settle()
    rerender({ ...usual, assetId: 'b' })
    expect(loadPart.mock.calls[0][2].aborted).toBe(true)
    await act(async () => finish(new Blob(['late'])))
    await settle()
    expect(result.current).toBeNull()
    expect(fetchPart).not.toHaveBeenCalled()
  })

  it('keeps the part for small movements and loads another one for large ones', async () => {
    const { result, rerender, unmount } = renderHook((props) => useSharpPart(props), {
      initialProps: usual,
    })
    await settle()
    expect(result.current?.url).toBe('blob:1')
    rerender({ ...usual, visible: { ...usual.visible, x: 0.409 } })
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(1)
    rerender({ ...usual, visible: { ...usual.visible, x: 0.6 } })
    await settle()
    expect(fetchPart).toHaveBeenCalledTimes(2)
    expect(result.current?.url).toBe('blob:2')
    expect(revoke).toHaveBeenCalledWith('blob:1')
    unmount()
    expect(revoke).toHaveBeenCalledWith('blob:2')
  })

  it('never shows a part of another photo or with other adjustments', async () => {
    const { result, rerender } = renderHook((props) => useSharpPart(props), {
      initialProps: usual,
    })
    await settle()
    rerender({ ...usual, adjustments: { exposure: 1 } })
    expect(result.current).toBeNull()
    await settle()
    expect(result.current).not.toBeNull()
    rerender({ ...usual, assetId: 'b' })
    expect(result.current).toBeNull()
  })

  it('stays with the preview if the original cannot be loaded', async () => {
    fetchPart.mockRejectedValue(new Error('404'))
    const { result } = renderHook(() => useSharpPart(usual))
    await settle()
    expect(result.current).toBeNull()
    expect(fetchPart).toHaveBeenCalledTimes(1)
  })
})
