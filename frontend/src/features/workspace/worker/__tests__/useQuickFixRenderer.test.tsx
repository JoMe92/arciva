import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  loadPhoto: vi.fn(async () => undefined),
  renderPhoto: vi.fn(async () => ({ width: 1, height: 1 })),
}))
vi.mock('../client', () => client)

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
      { url: '/b', assetId: 'b' },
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

  it('keeps loading when a slider starts to move', async () => {
    const { rerender } = start({ id: 'a', adjustments: null, editing: true })
    await pass(1000)
    const [, signal] = client.loadPhoto.mock.calls[0] as unknown as [unknown, AbortSignal]
    rerender({ id: 'a', adjustments: brighter, editing: true })
    await pass(0)
    expect(signal.aborted).toBe(false)
    expect(client.renderPhoto).toHaveBeenCalledTimes(1)
  })

  it('leaves a photo with adjustments to its render', async () => {
    start({ id: 'a', adjustments: brighter, editing: true })
    await pass(1000)
    expect(client.renderPhoto).toHaveBeenCalledTimes(1)
    expect(client.loadPhoto).not.toHaveBeenCalled()
  })
})
