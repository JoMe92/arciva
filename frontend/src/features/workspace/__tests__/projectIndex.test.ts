import { expect, it } from 'vitest'
import { indexPhotos, replacePhotos } from '../projectIndex'
import { mergeChanges, stackPairs } from '../photoChanges'
import type { Photo } from '../types'
import type { AssetListItem } from '../../../shared/api/assets'

const photo = (id: string, capturedAt?: string) =>
  ({ id, capturedAt, type: 'JPEG', status: 'READY', rating: 0 }) as Photo

it('reuses the date tree through 100 ratings and their confirmations', () => {
  const first = Array.from({ length: 5000 }, (_, i) => photo(String(i), '2024-01-03T11:00'))
  const original = indexPhotos(first)
  const tree = original.dates(first, false)
  let current = first
  for (let i = 0; i < 100; i++) {
    const id = String(i)
    current = replacePhotos(current, new Map([[id, 4 as const]]), (old, rating) => ({
      ...old,
      rating,
    }))
    current = mergeChanges(current, [{ id }] as AssetListItem[], 'newest', (_, old) => ({
      ...old!,
    }))
    const index = indexPhotos(current)
    expect(index.positions).toBe(original.positions)
    expect(index.dates(current, false)).toBe(tree)
    expect(index.get(id)?.rating).toBe(4)
    expect(original.get(id)?.rating).toBe(0)
  }
  expect(indexPhotos(current).get('missing')).toBeUndefined()
})

it('counts local days, including missing dates, and updates changed dates and upload status', () => {
  const a = photo('a', '2024-01-03T23:59')
  const b = photo('b', '2024-01-03T00:01')
  const photos = [a, b, photo('c', 'invalid')]
  const tree = indexPhotos(photos).dates(photos, false)
  expect(tree.years.map((year) => [year.year, year.count])).toEqual([
    ['2024', 2],
    ['unknown', 1],
  ])
  expect(tree.photoKeyMap.get('a')).toBe(tree.photoKeyMap.get('b'))
  const moved = replacePhotos(photos, new Map([['b', '2025-01-01T10:00']]), (old, capturedAt) => ({
    ...old,
    capturedAt,
  }))
  const changed = indexPhotos(moved).dates(moved, false)
  expect(changed.years.map((year) => year.year)).toEqual(['2025', '2024', 'unknown'])
  const waiting = replacePhotos(
    moved,
    new Map([['a', ['NOT_UPLOADED']]]),
    (old, metadataWarnings) => ({ ...old, metadataWarnings })
  )
  expect(indexPhotos(waiting).dates(waiting, false).years[1].count).toBe(0)
  expect(tree.years[0].count).toBe(2)
})

it('counts a stacked pair once and moves the entry when its RAW file arrives', () => {
  const jpeg = { ...photo('jpg', '2024-01-01'), pairId: 'p', pairedAssetId: 'raw' }
  const raw = {
    ...photo('raw', '2025-02-02'),
    type: 'RAW' as const,
    pairId: 'p',
    pairedAssetId: 'jpg',
    status: 'QUEUED' as const,
  }
  const files = [jpeg, raw]
  const index = indexPhotos(files)
  expect(index.dates(files, false).years).toHaveLength(2)
  expect(index.dates(stackPairs(files), true).years.map(({ year }) => year)).toEqual(['2024'])
  const ready = replacePhotos(files, new Map([['raw', 'READY' as const]]), (old, status) => ({
    ...old,
    status,
  }))
  expect(
    indexPhotos(ready)
      .dates(stackPairs(ready), true)
      .years.map(({ year }) => year)
  ).toEqual(['2025'])
})
