import { expect, it, vi } from 'vitest'
import type { AssetListItem } from '../../../shared/api/assets'
import {
  filterPhotos,
  mergeChanges,
  prepareChanges,
  stackPairs,
  waitingLast,
} from '../photoChanges'
import type { Photo } from '../types'

const photo = (id: string, day: number) =>
  ({ id, name: `${id}.jpg`, date: `2024-05-0${day}T10:00:00` }) as Photo
const item = (id: string, day: number) => ({ id, day }) as unknown as AssetListItem
const toPhoto = (from: AssetListItem) => photo(from.id, (from as unknown as { day: number }).day)
const ids = (photos: Photo[]) => photos.map(({ id }) => id).join('')

const PHOTOS = [photo('a', 5), photo('b', 3), photo('c', 1)]

it('inserts new photos in the order of the list', () => {
  const news = [item('n', 4)]
  expect(ids(mergeChanges(PHOTOS, news, 'newest', toPhoto))).toBe('anbc')
  expect(ids(mergeChanges([...PHOTOS].reverse(), news, 'oldest', toPhoto))).toBe('cbna')
  expect(ids(mergeChanges(PHOTOS, news, 'name', toPhoto))).toBe('abcn')
  expect(ids(mergeChanges(PHOTOS, news, 'added', toPhoto))).toBe('nabc')
})

it('moves a photo whose capture date became known and keeps the other objects', () => {
  const merged = mergeChanges(PHOTOS, [item('c', 9)], 'newest', toPhoto)
  expect(ids(merged)).toBe('cab')
  expect(merged[1]).toBe(PHOTOS[0])
  expect(mergeChanges(PHOTOS, [], 'newest', toPhoto)).toBe(PHOTOS)
})

it('parses a burst once per sort and breaks ties by filename in both directions', () => {
  const burst = [photo('a', 2), photo('c', 2)]
  const parse = vi.spyOn(Date, 'parse')
  try {
    const newest = mergeChanges(burst, [item('b', 2)], 'newest', toPhoto)
    expect(ids(newest)).toBe('cba')
    expect(parse).toHaveBeenCalledOnce()
    const oldest = mergeChanges(burst, [item('b', 2)], 'oldest', toPhoto)
    expect(ids(oldest)).toBe('abc')
    expect(parse).toHaveBeenCalledTimes(2)
  } finally {
    parse.mockRestore()
  }
})

const sequence = () =>
  Array.from({ length: 2048 }, (_, i) => ({
    ...photo(String(i), 1),
    date: new Date(Date.UTC(2024, 0, 1, 0, i)).toISOString(),
  }))

it('searches a locally ordered list after a rating without parsing every date again', () => {
  const sorted = mergeChanges(sequence(), [item('first', 3)], 'newest', toPhoto)
  const rated = mergeChanges(sorted, [item('42', 1)], 'newest', (_, old) => ({
    ...old!,
    rating: 4,
  }))
  const parse = vi.spyOn(Date, 'parse')
  try {
    const inserted = mergeChanges(rated, [item('next', 2)], 'newest', toPhoto)
    expect(parse.mock.calls.length).toBeLessThan(40)
    expect(inserted.slice(0, 3).map((p) => p.id)).toEqual(['first', 'next', '2047'])
    expect(inserted.find((p) => p.id === '42')?.rating).toBe(4)
    expect(rated[1].id).toBe('2047')
  } finally {
    parse.mockRestore()
  }
})

it('preserves the stable order of new, corrected and unchanged photos with equal keys', () => {
  const sameName = (row: AssetListItem) => ({ ...toPhoto(row), name: 'burst.jpg' })
  const before = mergeChanges(
    sequence(),
    [item('a', 5), item('b', 4), item('c', 3), item('d', 2)],
    'newest',
    sameName
  )
  const changed = [item('d', 4), item('x', 4), item('a', 4), item('y', 4)]
  const after = mergeChanges(before, changed, 'newest', sameName)
  expect(ids(after.slice(0, 6))).toBe('xyabdc')
  expect(after.slice(6)).toEqual(before.slice(4))
  expect(ids(before.slice(0, 4))).toBe('abcd')
})

it('sorts again when the order changes or a date makes binary search unreliable', () => {
  const before = mergeChanges(sequence(), [item('first', 3)], 'newest', toPhoto)
  const reversed = mergeChanges(before, [item('next', 4)], 'oldest', toPhoto)
  expect(reversed[0].id).toBe('0')
  expect(reversed.at(-1)?.id).toBe('next')
  const invalid = mergeChanges(before, [item('bad', 1)], 'newest', (row) => ({
    ...toPhoto(row),
    date: 'invalid',
  }))
  const parse = vi.spyOn(Date, 'parse')
  try {
    mergeChanges(invalid, [item('last', 2)], 'newest', toPhoto)
    expect(parse.mock.calls.length).toBeGreaterThan(2000)
  } finally {
    parse.mockRestore()
  }
})

it('uses one merged list for the count and repeated updates of the same snapshot', () => {
  const convert = vi.fn(toPhoto)
  const { merged, applyTo } = prepareChanges(PHOTOS, [item('n', 4)], 'newest', convert)
  expect(ids(merged)).toBe('anbc')
  expect(applyTo(PHOTOS, 'newest')).toBe(merged)
  expect(applyTo(PHOTOS, 'newest')).toBe(merged)
  expect(convert).toHaveBeenCalledOnce()
  expect(ids(PHOTOS)).toBe('abc')
})

it('keeps edits and ordering changes made while an import update is pending', () => {
  const { merged, applyTo } = prepareChanges(PHOTOS, [item('c', 9)], 'newest', toPhoto)
  const rated = { ...PHOTOS[1], rating: 4 as const }
  const current = [PHOTOS[0], rated, PHOTOS[2]]
  const updated = applyTo(current, 'newest')
  expect(ids(updated)).toBe('cab')
  expect(updated[2]).toBe(rated)
  expect(ids(applyTo(PHOTOS, 'name'))).toBe('abc')
  expect(ids(merged)).toBe('cab')
  expect(merged[2]).toBe(PHOTOS[1])
})

it('puts photos without a picture last', () => {
  const waiting = { ...photo('w', 9), status: 'QUEUED' } as Photo
  expect(ids(waitingLast([waiting, ...PHOTOS]))).toBe('abcw')
  expect(waitingLast(PHOTOS)).toBe(PHOTOS)
})

it('shows the JPEG of a pair until the RAW file is ready', () => {
  const jpeg = { ...photo('j', 1), type: 'JPEG', pairId: 'p', pairedAssetId: 'r' } as Photo
  const raw = { ...photo('r', 1), type: 'RAW', pairId: 'p', pairedAssetId: 'j' } as Photo
  const queued = { ...raw, status: 'QUEUED' } as Photo
  expect(stackPairs([queued, jpeg])).toEqual([
    expect.objectContaining({ id: 'j', isStacked: false }),
  ])
  expect(stackPairs([raw, jpeg])).toEqual([expect.objectContaining({ id: 'r', isStacked: true })])
})

it('reuses unchanged photos and pairs when another shot is rated', () => {
  const jpeg = { ...photo('j', 1), type: 'JPEG', pairId: 'p', pairedAssetId: 'r' } as Photo
  const raw = { ...photo('r', 1), type: 'RAW', pairId: 'p', pairedAssetId: 'j' } as Photo
  const before = stackPairs([jpeg, ...PHOTOS, raw])
  const after = stackPairs([jpeg, { ...PHOTOS[0], rating: 4 }, ...PHOTOS.slice(1), raw])
  expect(ids(after)).toBe('abcr')
  expect(after[0].rating).toBe(4)
  expect(after[1]).toBe(PHOTOS[1])
  expect(after[3]).toBe(before[3])
  const [updated] = stackPairs([jpeg, { ...raw, rating: 5 }])
  expect(updated).toMatchObject({ id: 'r', rating: 5, isStacked: true })
  expect(before[3].rating).not.toBe(5)
})

it('shares an unchanged list and counts hidden rejects even after another filter excludes a photo', () => {
  const all = () => true
  expect(filterPhotos(PHOTOS, true, all).filtered).toBe(PHOTOS)
  const list = [PHOTOS[0], { ...PHOTOS[1], rejected: true }, PHOTOS[2]]
  expect(filterPhotos(list, false, all).filtered).toBe(list)
  expect(filterPhotos(list, true, all)).toEqual({ filtered: [PHOTOS[0], PHOTOS[2]], rejected: 1 })
  expect(filterPhotos(list, true, (p) => p.id === 'c')).toEqual({
    filtered: [PHOTOS[2]],
    rejected: 1,
  })
  expect(filterPhotos(list, true, () => false)).toEqual({ filtered: [], rejected: 1 })
  expect(ids(list)).toBe('abc')
})
