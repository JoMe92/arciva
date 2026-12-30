import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../shared/api/photoStacks'
import { GridView } from '../components/Views'
import { arrangeStacks, countWithStacks, stacksByPhoto, withStacked } from '../photoStacks'
import type { Photo } from '../types'
import { usePhotoStacks } from '../usePhotoStacks'

vi.mock('../../../shared/api/photoStacks', () => ({
  fetchStacks: vi.fn(),
  makeStack: vi.fn(),
  dissolveStacks: vi.fn(),
}))

const photo = (id: string, values: Partial<Photo> = {}) =>
  ({ id, name: `${id}.jpg`, type: 'JPEG', tag: 'None', status: 'READY', ...values }) as Photo
const PHOTOS = ['a', 'b', 'c', 'd', 'e'].map((id) => photo(id))
const byPhoto = stacksByPhoto([{ cover_id: 'd', asset_ids: ['b', 'd', 'e'] }])
const ids = (photos: Photo[]) => photos.map(({ id }) => id).join('')
const closed = new Set<string>()

describe('arrangeStacks', () => {
  it('leaves only the photo on top of a closed stack', () => {
    const list = arrangeStacks(PHOTOS, byPhoto, closed)
    expect(ids(list)).toBe('adc')
    expect(list[1].stack).toEqual({ coverId: 'd', count: 3, open: false, top: true })
  })

  it('shows the photos of an open stack next to each other', () => {
    const list = arrangeStacks(PHOTOS, byPhoto, new Set(['d']))
    expect(ids(list)).toBe('adbec')
    expect(list.map(({ stack }) => stack?.top)).toEqual([undefined, true, false, false, undefined])
  })

  it('counts only photos that the filters let through', () => {
    const [, b, , d, e] = PHOTOS
    expect(arrangeStacks([b, e], byPhoto, closed)[0].stack).toMatchObject({ count: 2, top: true })
    expect(arrangeStacks([d], byPhoto, closed)).toEqual([d])
  })

  it('has the RAW file on top if the JPEG of the shot is hidden', () => {
    const raw = photo('raw', { type: 'RAW', pairedAssetId: 'd' })
    const stacks = stacksByPhoto([{ cover_id: 'd', asset_ids: ['a', 'd', 'raw'] }])
    expect(ids(arrangeStacks([PHOTOS[0], raw], stacks, closed))).toBe('raw')
  })

  it('keeps interleaved stacks in order and counts the same photos as the grid', () => {
    const stacks = stacksByPhoto([
      { cover_id: 'c', asset_ids: ['a', 'c'] },
      { cover_id: 'd', asset_ids: ['b', 'd', 'e'] },
    ])
    const open = new Set(['d'])
    const shown = arrangeStacks(PHOTOS, stacks, open)
    expect(ids(shown)).toBe('cdbe')
    expect(countWithStacks(PHOTOS, stacks, open)).toBe(shown.length)
    const filtered = PHOTOS.slice(1)
    expect(ids(arrangeStacks(filtered, stacks, closed))).toBe('dc')
    expect(countWithStacks(filtered, stacks, closed)).toBe(2)
    expect(countWithStacks(PHOTOS, new Map(), closed)).toBe(PHOTOS.length)
  })

  it('takes along what lies below a closed stack, but not from an open one', () => {
    const [a, top] = arrangeStacks(PHOTOS, byPhoto, closed)
    expect(withStacked([a, top], byPhoto)).toEqual(['a', 'b', 'd', 'e'])
    const opened = arrangeStacks(PHOTOS, byPhoto, new Set(['d']))
    expect(withStacked(opened.slice(0, 2), byPhoto)).toEqual(['a', 'd'])
  })
})

it.each([false, true])('opens a stack from the grid (compact: %s)', (compact) => {
  const onToggleStack = vi.fn()
  const onOpen = vi.fn()
  const items = arrangeStacks(PHOTOS, byPhoto, closed)
  render(
    <div>
      <GridView
        items={items}
        size={100}
        onOpen={onOpen}
        onToggleStack={onToggleStack}
        compact={compact}
      />
    </div>
  )
  const button = screen.getByRole('button', { name: 'Stack of 3 photos' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  expect(onToggleStack).toHaveBeenCalledExactlyOnceWith(items[1])
  expect(onOpen).not.toHaveBeenCalled()
})

describe('usePhotoStacks', () => {
  const start = (onError = vi.fn(), pushStep = vi.fn()) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return renderHook(() => usePhotoStacks('p', { photoCount: 5, onError, pushStep }), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    })
  }
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.fetchStacks).mockResolvedValue([])
  })

  it('shows what the server answers', async () => {
    vi.mocked(api.makeStack).mockResolvedValue([{ cover_id: 'a', asset_ids: ['a', 'b'] }])
    vi.mocked(api.dissolveStacks).mockResolvedValue([])
    const { result } = start()
    await waitFor(() => expect(api.fetchStacks).toHaveBeenCalled())
    act(() => result.current.stack(['a', 'b'], 'a'))
    await waitFor(() => expect(result.current.byPhoto.get('b')?.cover_id).toBe('a'))
    expect(api.makeStack).toHaveBeenCalledWith('p', { cover_id: 'a', asset_ids: ['a', 'b'] })
    act(() => result.current.unstack(['b']))
    await waitFor(() => expect(result.current.byPhoto.size).toBe(0))
  })

  it('takes a stack back, with the stacks that lost photos to it', async () => {
    const before = [
      { cover_id: 'd', asset_ids: ['b', 'd', 'e'] },
      { cover_id: 'x', asset_ids: ['x', 'y'] },
    ]
    const after = [{ cover_id: 'a', asset_ids: ['a', 'b'] }]
    vi.mocked(api.fetchStacks).mockResolvedValue(before)
    vi.mocked(api.makeStack).mockResolvedValueOnce(after).mockResolvedValueOnce(before)
    vi.mocked(api.dissolveStacks).mockResolvedValue([])
    const pushStep = vi.fn()
    const { result } = start(undefined, pushStep)
    await waitFor(() => expect(result.current.byPhoto.size).toBe(5))
    act(() => result.current.stack(['a', 'b'], 'a'))
    await waitFor(() => expect(pushStep).toHaveBeenCalledOnce())
    const [step] = pushStep.mock.calls[0]
    expect(step.description).toBe('stack of 2 photos')
    act(() => step.undo())
    await waitFor(() => expect(result.current.byPhoto.get('b')?.cover_id).toBe('d'))
    expect(api.dissolveStacks).toHaveBeenCalledWith('p', ['a', 'b'])
    expect(vi.mocked(api.makeStack).mock.calls[1]).toEqual(['p', before[0]])
  })

  it('restores each affected stack once in its original order, independent of selection order', async () => {
    const before = [
      { cover_id: 'a', asset_ids: ['a', 'b'] },
      { cover_id: 'c', asset_ids: ['c', 'd'] },
      { cover_id: 'e', asset_ids: ['e', 'f'] },
    ]
    vi.mocked(api.fetchStacks).mockResolvedValue(before)
    vi.mocked(api.dissolveStacks).mockResolvedValue([before[1]])
    vi.mocked(api.makeStack).mockResolvedValue(before)
    const pushStep = vi.fn()
    const { result } = start(undefined, pushStep)
    await waitFor(() => expect(result.current.byPhoto.size).toBe(6))
    act(() => result.current.unstack(['f', 'e', 'b', 'other']))
    await waitFor(() => expect(pushStep).toHaveBeenCalledOnce())
    act(() => pushStep.mock.calls[0][0].undo())
    await waitFor(() => expect(api.makeStack).toHaveBeenCalledTimes(2))
    expect(vi.mocked(api.makeStack).mock.calls).toEqual([
      ['p', before[0]],
      ['p', before[2]],
    ])
  })

  it('reports an error', async () => {
    vi.mocked(api.makeStack).mockRejectedValue(new Error('Offline'))
    const onError = vi.fn()
    const { result } = start(onError)
    act(() => result.current.stack(['a', 'b'], 'a'))
    await waitFor(() => expect(onError.mock.calls[0][0].message).toBe('Offline'))
  })
})
