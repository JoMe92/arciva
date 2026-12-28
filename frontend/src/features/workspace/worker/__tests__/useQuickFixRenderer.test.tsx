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

  it('draws a small picture of a photo first, and the whole one after it', async () => {
    const drafts = () => (client.renderPhoto.mock.calls as unknown[][]).map((call) => call[3])
    const { rerender, result } = start({ id: 'a', adjustments: brighter, editing: false })
    await pass(1000)
    expect(drafts()).toEqual([true, false])
    expect(result.current.rendered?.draft).toBe(false)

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
    expect(renderThumb).toHaveBeenCalledWith('a', '/small-a', brighter, expect.any(AbortSignal))
    expect(result.current.rendered).toMatchObject({ image: small, draft: true })
    finish({ width: 9, height: 9 })
    await pass(1000)
    expect(result.current.rendered).toMatchObject({ image: { width: 9 }, draft: false })

    renderThumb.mockRejectedValueOnce(new Error('gone'))
    rerender({ id: 'b' })
    await pass(1000)
    expect(result.current.rendered).toMatchObject({ assetId: 'b', draft: false })
    expect(result.current.error).toBeNull()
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
