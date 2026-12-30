import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Render = { assetId: string; exposure: number; finish: () => Promise<void> }
/** Instead of pixels, it says what was drawn. */
const picture = (drawn: string, megabytes = 0) => ({
  drawn,
  data: { byteLength: megabytes * 1024 * 1024 },
})
const renders = vi.hoisted(() => [] as unknown[]) as Render[]

vi.mock('../client', () => ({
  renderPixels: (
    pixels: { bitmap: { url: string } },
    assetId: string,
    adjustments: { exposure: { exposure: number } }
  ) =>
    new Promise((resolve) => {
      const { exposure } = adjustments.exposure
      renders.push({
        assetId,
        exposure,
        finish: () => act(async () => resolve(picture(`${pixels.bitmap.url}:${exposure}`))),
      })
    }),
}))

import { ImageHistory, RecentImages } from '../../../../shared/recentImages'
import { renderThumb, useThumbRender } from '../useThumbRender'

const edits = (exposure: number) => ({ exposure: { exposure } })
const show = (assetId: string, exposure: number | null, url: string | null = `/${assetId}`) =>
  renderHook(
    (props: { exposure: number | null; url: string | null }) =>
      useThumbRender(assetId, props.url, props.exposure === null ? null : edits(props.exposure)),
    { initialProps: { exposure, url } }
  )

describe('useThumbRender', () => {
  let slow: Record<string, () => void>

  beforeEach(() => {
    renders.length = 0
    slow = {}
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/slow')) await new Promise<void>((done) => (slow[url] = done))
        return { ok: true, blob: async () => url }
      })
    )
    vi.stubGlobal('createImageBitmap', async (url: string) => ({
      url,
      width: url.startsWith('/large') ? 4608 : 1,
      height: url.startsWith('/large') ? 5120 : 1,
      close: () => undefined,
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('limits concurrent reads and stops one only after its last tile leaves', async () => {
    const first = show('shared-one', 1, '/slow-shared')
    const last = show('shared-two', 1, '/slow-shared')
    const others = ['slow-two', 'slow-three', 'slow-four'].map((name) => show(name, 1))
    expect(fetch).toHaveBeenCalledTimes(3)
    const signal = vi.mocked(fetch).mock.calls[0][1]!.signal!
    first.unmount()
    expect(signal.aborted).toBe(false)
    last.unmount()
    expect(signal.aborted).toBe(true)
    await act(async () => slow['/slow-shared']())
    expect(fetch).toHaveBeenCalledTimes(4)
    for (const tile of others) tile.unmount()
    await act(async () => Object.values(slow).forEach((finish) => finish()))
    expect(renders).toHaveLength(0)
  })

  it('does nothing for a photo without edits', () => {
    expect(show('plain', null).result.current).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('waits while the grid moves fast, but shows what was drawn before', async () => {
    const tile = (mayRender: boolean) =>
      renderHook((may: boolean) => useThumbRender('moving', '/moving', edits(0.1), may), {
        initialProps: mayRender,
      })
    const { result, rerender } = tile(false)
    expect(result.current).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    rerender(true)
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    expect(result.current).toMatchObject({ drawn: '/moving:0.1' })
    expect(tile(false).result.current).toMatchObject({ drawn: '/moving:0.1' })
  })

  it('skips positions of the slider that are already out of date', async () => {
    const { result, rerender } = show('drag', 0.1)
    await waitFor(() => expect(renders).toHaveLength(1))
    for (const exposure of [0.2, 0.3, 0.4]) rerender({ exposure, url: '/drag' })
    await renders[0].finish()
    expect(result.current).toMatchObject({ drawn: '/drag:0.1' })
    await waitFor(() => expect(renders).toHaveLength(2))
    expect(renders[1].exposure).toBe(0.4)
    await renders[1].finish()
    expect(result.current).toMatchObject({ drawn: '/drag:0.4' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([true, false])(
    'keeps the cached picture after a quick undo (exact: %s)',
    async (exact) => {
      const id = exact ? 'undo-look' : 'undo-grid'
      const tile = () =>
        renderHook((value) => useThumbRender(id, '/' + id, edits(value), true, { exact }), {
          initialProps: 0.1,
        })
      const { result, rerender, unmount } = tile()
      await waitFor(() => expect(renders).toHaveLength(1))
      await renders[0].finish()
      const first = result.current
      expect(first).toMatchObject({ drawn: `/${id}:0.1` })
      rerender(0.2)
      await waitFor(() => expect(renders).toHaveLength(2))
      rerender(0.1)
      expect(result.current).toBe(first)
      await renders[1].finish()
      expect(result.current).toBe(first)
      unmount()
      expect(tile().result.current).toBe(first)
      expect(renders).toHaveLength(2)
    }
  )

  it('renders all photos in turn while a slider moves', async () => {
    const tiles = ['one', 'two', 'three'].map((id) => ({ id, ...show(id, 0.1) }))
    const order: string[] = []
    for (let step = 0; step < 6; step++) {
      await waitFor(() => expect(renders).toHaveLength(step + 1))
      order.push(renders[step].assetId)
      for (const { id, rerender } of tiles) rerender({ exposure: 0.2 + step / 10, url: `/${id}` })
      await renders[step].finish()
    }
    expect(new Set(order.slice(0, 3)).size).toBe(3)
    expect(order.slice(3)).toEqual(order.slice(0, 3))
    tiles.forEach(({ unmount }) => unmount())
    await waitFor(() => expect(renders).toHaveLength(7))
    await renders[6].finish()
  })

  it('keeps the grid picture when the first preview of the open photo is cancelled', async () => {
    const grid = show('first', 0.1)
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    const controller = new AbortController()
    const preview = renderThumb('first', '/first', edits(0.2), controller.signal)
    await waitFor(() => expect(renders).toHaveLength(2))
    const cancelled = expect(preview).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await renders[1].finish()
    await cancelled
    expect(show('first', 0.1).result.current).toBe(grid.result.current)
    expect(renders).toHaveLength(2)
  })

  it('does not wait for a file that takes long', async () => {
    show('slow', 0.1)
    show('fast', 0.1)
    await waitFor(() => expect(renders.map(({ assetId }) => assetId)).toEqual(['fast']))
    await renders[0].finish()
    await act(async () => slow['/slow']())
    await waitFor(() => expect(renders).toHaveLength(2))
    await renders[1].finish()
  })

  it('shows the render at once when the tile comes back, and none without edits', async () => {
    const first = show('back', 0.1)
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    first.unmount()
    const { result, rerender } = show('back', 0.1)
    expect(result.current).toMatchObject({ drawn: '/back:0.1' })
    expect(renders).toHaveLength(1)
    rerender({ exposure: null, url: '/back' })
    expect(result.current).toBeNull()
  })

  it('drops the picture of a photo that was turned', async () => {
    const { result, rerender } = show('turn', 0.1)
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    rerender({ exposure: 0.1, url: null })
    rerender({ exposure: 0.1, url: '/turn?2' })
    expect(result.current).toBeNull()
    await waitFor(() => expect(renders).toHaveLength(2))
    await renders[1].finish()
    expect(result.current).toMatchObject({ drawn: '/turn?2:0.1' })
  })

  it('shows no picture of other edits or photos if it has to be exact', async () => {
    const { result, rerender } = renderHook(
      ({ exposure, url }) => useThumbRender('tile', url, edits(exposure), true, { exact: true }),
      { initialProps: { exposure: 0.1, url: '/tile' } }
    )
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    expect(result.current).toMatchObject({ drawn: '/tile:0.1' })
    for (const next of [
      { exposure: 0.2, url: '/tile' },
      { exposure: 0.2, url: '/other' },
    ]) {
      rerender(next)
      expect(result.current).toBeNull()
      const count = renders.length
      await waitFor(() => expect(renders.length).toBeGreaterThan(count - 1))
      await waitFor(() => expect(renders.at(-1)?.exposure).toBe(0.2))
      await renders.at(-1)!.finish()
    }
    await waitFor(() => expect(result.current).toMatchObject({ drawn: '/other:0.2' }))
  })

  it('renders the tiles on the screen before the others', async () => {
    const tile = (id: string, first: boolean) =>
      renderHook((inSight: boolean) => useThumbRender(id, '/same', edits(0.1), true, { inSight }), {
        initialProps: first,
      })
    tile('a', false)
    const b = tile('b', false)
    tile('c', true)
    // Scrolled there while the pictures are waiting.
    b.rerender(true)
    for (const [index, id] of ['b', 'c', 'a'].entries()) {
      await waitFor(() => expect(renders).toHaveLength(index + 1))
      expect(renders[index].assetId).toBe(id)
      await renders[index].finish()
    }
  })

  it('does not replace a cached undo with an older render that finished later', async () => {
    const { result, rerender } = show('undo', 0.1)
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    rerender({ exposure: 0.2, url: '/undo' })
    await waitFor(() => expect(renders).toHaveLength(2))
    rerender({ exposure: 0.1, url: '/undo' })
    await renders[1].finish()
    expect(result.current).toMatchObject({ drawn: '/undo:0.1' })
    expect(show('undo', 0.1).result.current).toMatchObject({ drawn: '/undo:0.1' })
    expect(renders).toHaveLength(2)
  })

  it('shares an in-flight file with the open photo even when its tile leaves', async () => {
    const tile = show('shared', 0.1, '/slow-open')
    const open = renderThumb('shared', '/slow-open', edits(0.2), new AbortController().signal)
    tile.unmount()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(vi.mocked(fetch).mock.calls[0][1]!.signal!.aborted).toBe(false)
    await act(async () => slow['/slow-open']())
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    expect(await open).toMatchObject({ drawn: '/slow-open:0.2' })
  })

  it('does not reuse another account, size or file version, even at the same asset id', async () => {
    const first = new RecentImages('first')
    const second = new RecentImages('second')
    let history = first
    const { result, rerender } = renderHook(
      ({ url, edge }) => useThumbRender('same', url, edits(0.1), true, { edge }),
      {
        initialProps: { url: '/photo?v=1#fragment', edge: 60 },
        wrapper: ({ children }) => <ImageHistory value={history}>{children}</ImageHistory>,
      }
    )
    await waitFor(() => expect(renders).toHaveLength(1))
    await renders[0].finish()
    expect(result.current).toMatchObject({ drawn: '/photo?v=1#fragment:0.1' })
    for (const [index, [account, edge, version]] of (
      [
        [second, 60, 1],
        [second, 120, 1],
        [second, 120, 2],
      ] as const
    ).entries()) {
      history = account
      rerender({ url: '/photo?v=' + version + '#fragment', edge })
      expect(result.current).toBeNull()
      await waitFor(() => expect(renders).toHaveLength(index + 2))
      await renders[index + 1].finish()
    }
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it('keeps the files of many small photos, but only some of large ones', async () => {
    const render = async (id: string, exposure: number) => {
      const before = renders.length
      const { unmount } = show(id, exposure)
      await waitFor(() => expect(renders).toHaveLength(before + 1))
      await renders[before].finish()
      unmount()
    }
    const small = Array.from({ length: 150 }, (_, index) => `small-${index}`)
    for (const id of small) await render(id, 0.1)
    await render(small[0], 0.2)
    expect(fetch).toHaveBeenCalledTimes(150)

    for (const id of ['large-1', 'large-2', 'large-3']) await render(id, 0.1)
    await render('large-3', 0.2)
    expect(fetch).toHaveBeenCalledTimes(153)
    await render('large-1', 0.2)
    expect(fetch).toHaveBeenCalledTimes(154)
  })
})
