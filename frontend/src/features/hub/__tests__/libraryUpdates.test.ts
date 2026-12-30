import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { updateLists, withChanged } from '../libraryUpdates'

afterEach(() => vi.unstubAllGlobals())

const photo = (id: string, day: number, name = id): ImageHubAsset => ({
  asset_id: id,
  original_filename: name,
  type: 'JPEG',
  taken_at: `2024-05-${String(day).padStart(2, '0')}T10:00:00`,
  projects: [],
})
const pages = (more: string | null) => ({
  pageParams: [undefined, '2'],
  pages: [
    { assets: [photo('a', 9), photo('b', 8)], total: 6, next_cursor: '2', buckets: [] },
    { assets: [photo('c', 7), photo('d', 6)], total: 6, next_cursor: more, buckets: [] },
  ],
})
const ALL = { mode: 'all' } as const
const names = (data: ReturnType<typeof withChanged>) =>
  data.pages.map(({ assets }) => assets.map(({ original_filename }) => original_filename))

it('puts new photos in their place and leaves the others as they are', () => {
  const before = pages('4')
  const after = withChanged(before, new Set(['n']), [photo('n', 8, 'new')], ALL)
  expect(names(after)).toEqual([
    ['a', 'b'],
    ['new', 'c', 'd'],
  ])
  expect(after.pages[0].assets[0]).toBe(before.pages[0].assets[0])
  expect(after.pages[1]).toMatchObject({ total: 7, next_cursor: '5' })
})

it('leaves older photos to the page that is not loaded yet', () => {
  const after = withChanged(pages('4'), new Set(['n']), [photo('n', 1)], ALL)
  expect(names(after).flat()).toEqual(['a', 'b', 'c', 'd'])
  const complete = withChanged(pages(null), new Set(['n']), [photo('n', 1)], ALL)
  expect(names(complete).flat()).toEqual(['a', 'b', 'c', 'd', 'n'])
})

it('changes, moves and removes photos', () => {
  const found = [photo('b', 8, 'changed'), photo('d', 10, 'moved')]
  const after = withChanged(pages('4'), new Set(['a', 'b', 'd']), found, ALL)
  expect(names(after)).toEqual([['moved', 'changed'], ['c']])
  expect(after.pages[0].total).toBe(5)
  expect(after.pages[1].next_cursor).toBe('3')
})

it('keeps the order of a search', () => {
  const found = [photo('d', 10, 'dated'), photo('n', 9)]
  const after = withChanged(pages(null), new Set(['d', 'n']), found, ALL, true)
  expect(names(after).flat()).toEqual(['a', 'b', 'c', 'dated'])
})

it('takes no photo out of a list only because there is no connection', async () => {
  const client = new QueryClient()
  const queryKey = ['imagehub-assets', ALL, undefined]
  client.setQueryData(queryKey, pages(null))
  const stop = new QueryObserver(client, { queryKey, staleTime: Infinity }).subscribe(() => {})
  const answer = (more: object) =>
    vi.stubGlobal('fetch', async () => Response.json({ assets: [], total: 0, ...more }))
  answer({ server_missing: true })
  await expect(updateLists(client, ['a'])).rejects.toThrow('No connection')
  expect(names(client.getQueryData(queryKey)!).flat()).toEqual(['a', 'b', 'c', 'd'])
  // The server says that it is gone.
  answer({})
  await updateLists(client, ['a'])
  expect(names(client.getQueryData(queryKey)!).flat()).toEqual(['b', 'c', 'd'])
  stop()
})
