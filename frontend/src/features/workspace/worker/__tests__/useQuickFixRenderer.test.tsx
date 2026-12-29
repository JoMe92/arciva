import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  loadPhoto: vi.fn(async () => undefined),
  renderPhoto: vi.fn(async () => ({ width: 1, height: 1 })),
}))
vi.mock('../client', () => client)
const { renderThumb } = vi.hoisted(() => ({ renderThumb: vi.fn() }))
vi.mock('../useThumbRender', () => ({ renderThumb }))

import { useQuickFixRenderer } from '../useQuickFixRenderer'

const photo = (id: string) => ({ id, preview_url: `/${id}` })
const brighter = { exposure: { exposure: 0.5 } }

type Props = { id: string; adjustments: typeof brighter | null; editing: boolean }

describe('useQuickFixRenderer', () => {
  const start = (initialProps: Props) =>
    renderHook(
      ({ id, adjustments, editing }: Props) =>
        useQuickFixRenderer(photo(id), adjustments, false, editing),
      { initialProps }
    )
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })
  afterEach(() => vi.useRealTimers())

  it('loads the photo as soon as the sliders are shown', async () => {
    const { rerender } = start({ id: 'a', adjustments: null, editing: false })
    await pass(1000)
    expect(client.loadPhoto).not.toHaveBeenCalled()
    rerender({ id: 'a', adjustments: null, editing: true })
    await pass(1000)
    expect(client.loadPhoto).toHaveBeenCalledTimes(1)
    expect(client.renderPhoto).not.toHaveBeenCalled()
  })

  it('does not load photos that the user passes by', async () => {
    const { rerender } = start({ id: 'a', adjustments: null, editing: true })
    await pass(50)
    rerender({ id: 'b', adjustments: null, editing: true })
    await pass(1000)
    expect(client.loadPhoto).toHaveBeenCalledTimes(1)
    expect(client.loadPhoto).toHaveBeenCalledWith(
      { url: '/b', assetId: 'b', account: null },
      expect.any(AbortSignal)
    )
  })

  it('shows the photo in full quality while a held slider rests', async () => {
    const { rerender } = renderHook(
      ({ adjustments }) => useQuickFixRenderer(photo('a'), adjustments, true),
      { initialProps: { adjustments: brighter } }
    )
    await pass(200)
    rerender({ adjustments: { exposure: { exposure: 0.6 } } })
    await pass(200)
    const drafts = () => (client.renderPhoto.mock.calls as unknown[][]).map((call) => call[3])
    expect(drafts()).toEqual([true, true])
    await pass(300)
    expect(drafts()).toEqual([true, true, false])
  })

  it('draws a small picture of a photo first, and the whole one after it', async () => {
    const drafts = () => (client.renderPhoto.mock.calls as unknown[][]).map((call) => call[3])
    const { rerender, result } = start({ id: 'a', adjustments: brighter, editing: false })
    await pass(1000)
    expect(drafts()).toEqual([true, false])
    expect(result.current.rendered?.first).toBe(false)

    // There is a picture already, which stays until the whole one is there.
    rerender({ id: 'a', adjustments: { exposure: { exposure: 0.6 } }, editing: false })
    await pass(1000)
    expect(drafts()).toEqual([true, false, false])
    rerender({ id: 'b', adjustments: brighter, editing: false })
    await pass(1000)
    expect(drafts()).toEqual([true, false, false, true, false])
  })

  it('begins with the thumbnail if there is one, and goes on without it if it fails', async () => {
    const small = { width: 1, height: 1 }
    renderThumb.mockResolvedValueOnce(small)
    let finish = (_: unknown) => {}
    client.renderPhoto.mockReturnValueOnce(new Promise((done) => (finish = done)) as never)
    const { result, rerender } = renderHook(
      ({ id }) => useQuickFixRenderer({ ...photo(id), small_url: `/small-${id}` }, brighter),
      { initialProps: { id: 'a' } }
    )
    await pass(1000)
    expect(renderThumb).toHaveBeenCalledWith(
      'a',
      '/small-a',
      brighter,
      expect.any(AbortSignal),
      null
    )
    expect(result.current.rendered).toMatchObject({ image: small, first: true })
    finish({ width: 9, height: 9 })
    await pass(1000)
    expect(result.current.rendered).toMatchObject({ image: { width: 9 }, first: false })

    renderThumb.mockRejectedValueOnce(new Error('gone'))
    rerender({ id: 'b' })
    await pass(1000)
    expect(result.current.rendered).toMatchObject({ assetId: 'b', first: false })
    expect(result.current.error).toBeNull()
  })

  it('cancels a waiting draft and never lets its late answer replace the release', async () => {
    let finish!: (image: { width: number; height: number }) => void
    client.renderPhoto.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result, rerender } = renderHook(
      ({ value, draft }) => useQuickFixRenderer(photo('held'), value, draft),
      { initialProps: { value: brighter, draft: true } }
    )
    await pass(200)
    const calls = client.renderPhoto.mock.calls as unknown[][]
    const signal = calls[0][2] as AbortSignal
    const latest = { exposure: { exposure: 0.9 } }
    rerender({ value: latest, draft: false })
    await pass(200)
    expect(signal.aborted).toBe(true)
    expect(calls.at(-1)?.[3]).toBe(false)
    expect(result.current.rendered?.adjustments).toBe(latest)
    finish({ width: 999, height: 999 })
    await pass(1000)
    expect(result.current.rendered?.image.width).toBe(1)
    expect(calls).toHaveLength(3)
  })

  it('lets a running frame paint, skips pending positions and keeps the full release', async () => {
    let finish!: (image: { width: number; height: number }) => void
    client.renderPhoto.mockImplementationOnce((...args: unknown[]) => {
      ;(args[4] as () => void)()
      return new Promise((resolve) => (finish = resolve))
    })
    const { rerender, result } = renderHook(
      ({ value, draft }) => useQuickFixRenderer(photo('drag'), value, draft),
      { initialProps: { value: brighter, draft: true } }
    )
    await pass(200)
    for (const exposure of [0.6, 0.7, 0.8]) {
      rerender({ value: { exposure: { exposure } }, draft: exposure !== 0.8 })
    }
    expect(client.renderPhoto).toHaveBeenCalledTimes(1)
    finish({ width: 4, height: 4 })
    await pass(1000)
    expect(client.renderPhoto).toHaveBeenCalledTimes(2)
    expect((client.renderPhoto.mock.calls as unknown[][])[1][3]).toBe(false)
    expect(result.current.rendered?.adjustments.exposure?.exposure).toBe(0.8)
  })

  it('hides the old file when the version changes under the same asset id', async () => {
    const { result, rerender } = renderHook(
      (version: number) =>
        useQuickFixRenderer({ id: 'same', preview_url: '/same?v=' + version }, brighter),
      { initialProps: 1 }
    )
    await pass(1000)
    expect(result.current.rendered).not.toBeNull()
    rerender(2)
    expect(result.current.rendered).toBeNull()
    await pass(1000)
    expect(result.current.rendered?.first).toBe(false)
  })

  it('keeps loading when a slider starts to move', async () => {
    const { rerender } = start({ id: 'a', adjustments: null, editing: true })
    await pass(1000)
    const [, signal] = client.loadPhoto.mock.calls[0] as unknown as [unknown, AbortSignal]
    rerender({ id: 'a', adjustments: brighter, editing: true })
    await pass(1000)
    expect(signal.aborted).toBe(false)
    expect(client.renderPhoto).toHaveBeenCalled()
  })

  it('leaves a photo with adjustments to its render', async () => {
    start({ id: 'c', adjustments: brighter, editing: true })
    await pass(1000)
    expect(client.renderPhoto).toHaveBeenCalled()
    expect(client.loadPhoto).not.toHaveBeenCalled()
  })
})
