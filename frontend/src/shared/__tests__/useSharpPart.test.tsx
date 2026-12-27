import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPhotoPart } from '../api/assets'
import { noteMobileData, resetMobileData } from '../mobileData'
import { useSharpPart, withMargin } from '../hooks/useSharpPart'

vi.mock('../api/assets', () => ({ fetchPhotoPart: vi.fn() }))

const usual = {
  assetId: 'a',
  previewUrl: '/a.jpg',
  previewWidth: 2048,
  adjustments: null as object | null,
  visible: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
  photoWidth: 5000,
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
    vi.unstubAllGlobals()
  })

  it('loads more than is visible, but never more than the photo', () => {
    const inside = withMargin({ x: 0.4, y: 0.4, width: 0.2, height: 0.2 })
    expect(inside.x).toBeCloseTo(0.36)
    expect(inside.width).toBeCloseTo(0.28)
    const corner = withMargin({ x: 0, y: 0.9, width: 0.2, height: 0.1 })
    expect(corner.x).toBe(0)
    expect(corner.y + corner.height).toBeCloseTo(1)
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
    resetMobileData()
  })

  it('keeps the part for small movements and loads another one for large ones', async () => {
    const { result, rerender, unmount } = renderHook((props) => useSharpPart(props), {
      initialProps: usual,
    })
    await settle()
    expect(result.current?.url).toBe('blob:1')
    rerender({ ...usual, visible: { ...usual.visible, x: 0.43 } })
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
