import { expect, it } from 'vitest'
import { indexPhotos, matchingPositions, orderPhotos, replacePhotos } from '../projectIndex'
import { mergeChanges, stackPairs, waitingLast } from '../photoChanges'
import type { Photo } from '../types'
import type { AssetListItem } from '../../../shared/api/assets'

const photo = (id: string, capturedAt?: string) =>
  ({ id, capturedAt, type: 'JPEG', status: 'READY', rating: 0 }) as Photo

it('uses the current photos and keeps new imports after the IDs in the answer', () => {
  const photos = [photo('first'), photo('new'), photo('last'), photo('newer')]
  const original = indexPhotos(photos)
  const rated = replacePhotos(photos, new Map([['last', 4 as const]]), (old, rating) => ({
    ...old,
    rating,
  }))
  const ids = ['gone', 'last', 'first']
  const result = orderPhotos(rated, ids)
  expect(result).toEqual([rated[2], rated[0], rated[1], rated[3]])
  expect(result[0]).toBe(rated[2])
  expect(result[0].rating).toBe(4)
  expect(original.positions.get('last')).toBe(2)
  expect(indexPhotos(result).positions.get('last')).toBe(0)
  expect(ids).toEqual(['gone', 'last', 'first'])
})

it('changes only the positions when reordering the same files, including a late import', () => {
  const jpeg = { ...photo('jpg', '2024-01-01'), pairId: 'p', pairedAssetId: 'raw' }
  const raw = {
    ...photo('raw', '2025-02-02'),
    type: 'RAW' as const,
    pairId: 'p',
    pairedAssetId: 'jpg',
  }
  const pending = { ...photo('new'), status: 'UPLOADING' as const, source: 'phone' as const }
  const files = [jpeg, pending, raw]
  const before = indexPhotos(files)
  const tree = before.dates(stackPairs(files), true)

  const ordered = orderPhotos(files, ['gone', 'raw', 'jpg'])
  const after = indexPhotos(ordered)
  expect([...after.positions.keys()]).toEqual(['raw', 'jpg', 'new'])
  expect(after.get('new')).toBe(pending)
  expect(before.get('jpg')).toBe(jpeg)
  expect(after).toMatchObject({ readyCount: 2, phoneCount: 1, hasWaiting: true, photosWait: true })
  expect(after.pairs).toBe(before.pairs)
  expect(after.dates(stackPairs(ordered), true)).toBe(tree)

  const moved = replacePhotos(ordered, new Map([['raw', '2026-03-03']]), (old, capturedAt) => ({
    ...old,
    capturedAt,
  }))
  expect(indexPhotos(moved).dates(stackPairs(moved), true).years[0].year).toBe('2026')
  expect(tree.years[0].year).toBe('2025')
  expect(after.dates(ordered, false).photoKeyMap.has('jpg')).toBe(true)
})

it('preserves the published list when the requested order is already shown', () => {
  const photos = [photo('a'), photo('b')]
  expect(orderPhotos(photos, ['a', 'b'])).toBe(photos)
  expect(orderPhotos(photos, [])).toBe(photos)
})

it('uses the last rank of each ID without losing or duplicating files', () => {
  const a = photo('a')
  const b = photo('b')
  const copy = { ...a, rating: 5 as const }
  const ids = ['a', 'b', 'a']
  expect(orderPhotos([a, b], ids)).toEqual([b, a])
  expect(orderPhotos([a, b, copy], ids)).toEqual([b, a, copy])
})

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

it('reuses positions and the calendar as previews arrive or start processing again', () => {
  const queued = (id: string) => ({
    ...photo(id, '2026-01-03'),
    status: 'QUEUED' as const,
  })
  const photos = [
    queued('a'),
    photo('b'),
    queued('c'),
    { ...queued('d'), metadataWarnings: ['NOT_UPLOADED'] },
  ]
  const first = indexPhotos(photos)
  const tree = first.dates(waitingLast(photos), false)
  const preview = (old: Photo, thumbSrc: string | null) => ({ ...old, thumbSrc })
  const some = replacePhotos(photos, new Map([['a', '/a']]), preview)
  const both = replacePhotos(some, new Map([['c', '/c']]), preview)
  const again = replacePhotos(
    both,
    new Map([
      ['a', null],
      ['d', '/d'],
    ]),
    preview
  )
  for (const list of [some, both, again]) {
    const current = indexPhotos(list)
    expect(current.positions).toBe(first.positions)
    expect(current.dates(waitingLast(list), false)).toBe(tree)
    expect(current.get('a')).toBe(list[0])
    expect(current.uploaded).toBe(3)
  }
  expect(indexPhotos(some).photosWait).toBe(true)
  expect(indexPhotos(both)).toMatchObject({ hasWaiting: true, photosWait: false })
  expect(indexPhotos(again)).toMatchObject({ hasWaiting: true, photosWait: true })
  expect(first.get('a')?.thumbSrc).toBeUndefined()
  expect(first.photosWait).toBe(true)
})

it('rebuilds the maps when a file gets a server ID or a new pair link', () => {
  const photos = [photo('local'), photo('raw')]
  const renamed = replacePhotos(photos, new Map([['local', 'jpg']]), (old, id) => ({ ...old, id }))
  expect(indexPhotos(renamed).get('local')).toBeUndefined()
  expect(indexPhotos(renamed).get('jpg')).toBe(renamed[0])
  const paired = replacePhotos(renamed, new Map([['jpg', 'raw']]), (old, pairedAssetId) => ({
    ...old,
    pairedAssetId,
  }))
  expect(indexPhotos(paired).pairs.get('jpg')).toBe('raw')
  expect(indexPhotos(renamed).pairs.size).toBe(0)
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
  expect(indexPhotos(moved).positions).toBe(indexPhotos(photos).positions)
  const changed = indexPhotos(moved).dates(moved, false)
  expect(changed.years.map((year) => year.year)).toEqual(['2025', '2024', 'unknown'])
  const waiting = replacePhotos(
    moved,
    new Map([['a', ['NOT_UPLOADED']]]),
    (old, metadataWarnings) => ({ ...old, metadataWarnings })
  )
  expect(indexPhotos(waiting).positions).toBe(indexPhotos(photos).positions)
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
  expect(indexPhotos(ready).positions).toBe(index.positions)
  expect(
    indexPhotos(ready)
      .dates(stackPairs(ready), true)
      .years.map(({ year }) => year)
  ).toEqual(['2025'])
})

it('counts files before grouping and keeps processing separate from missing uploads', () => {
  const missing = {
    ...photo('a'),
    status: 'UPLOADING' as const,
    metadataWarnings: ['NOT_UPLOADED'],
  }
  const local = { ...photo('b'), onPhone: true, source: 'not-phone' as const }
  const files = [missing, local]
  const first = indexPhotos(files)
  expect(first).toMatchObject({
    uploaded: 1,
    readyCount: 1,
    phoneCount: 0,
    hasWaiting: true,
    photosWait: false,
  })
  const uploading = replacePhotos(files, new Map([['a', []]]), (old, metadataWarnings) => ({
    ...old,
    metadataWarnings,
  }))
  expect(indexPhotos(uploading)).toMatchObject({ uploaded: 2, photosWait: true })
  const preview = replacePhotos(uploading, new Map([['a', '/a']]), (old, thumbSrc) => ({
    ...old,
    thumbSrc,
  }))
  expect(indexPhotos(preview)).toMatchObject({
    readyCount: 1,
    hasWaiting: false,
    photosWait: false,
  })
  const processed = replacePhotos(
    preview,
    new Map([
      ['a', true],
      ['b', true],
    ]),
    (old) => ({ ...old, status: 'READY', source: 'phone' })
  )
  expect(indexPhotos(processed)).toMatchObject({ readyCount: 2, phoneCount: 2 })
  expect(indexPhotos(processed).positions).toBe(indexPhotos(preview).positions)
  const changed = replacePhotos(processed, new Map([['a', true]]), (old) => ({
    ...old,
    status: 'PROCESSING',
    source: null,
  }))
  expect(indexPhotos(changed)).toMatchObject({ readyCount: 1, phoneCount: 1, hasWaiting: false })
  expect(indexPhotos(processed)).toMatchObject({ readyCount: 2, phoneCount: 2 })
  expect(first).toMatchObject({ uploaded: 1, readyCount: 1, phoneCount: 0 })
})

it('looks up sparse matches in project order or by relevance, including position zero', () => {
  const files = Array.from({ length: 100 }, (_, i) => photo(String(i)))
  const { positions } = indexPhotos(files)
  const ids = new Set(['52', '99', 'missing', '0', '8'])
  const hits = matchingPositions(positions, ids, null)
  expect(hits).toEqual([0, 8, 52, 99])
  const ranks = new Map(['99', '0', '52', '8'].map((id, i) => [id, i]))
  expect(matchingPositions(positions, ids, ranks)).toEqual([99, 0, 52, 8])
  expect(matchingPositions(positions, new Set(), null)).toEqual([])
  expect(matchingPositions(positions, null, null)).toBeNull()
  expect(matchingPositions(positions, new Set(positions.keys()), null)).toBeNull()
  const rated = replacePhotos(files, new Map([['8', 5 as const]]), (p, rating) => ({
    ...p,
    rating,
  }))
  expect(indexPhotos(rated).positions).toBe(positions)
  expect(hits!.map((i) => rated[i].rating)).toEqual([0, 5, 0, 0])
})
