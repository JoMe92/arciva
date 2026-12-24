import { expect, it } from 'vitest'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { withChanged } from '../libraryUpdates'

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
