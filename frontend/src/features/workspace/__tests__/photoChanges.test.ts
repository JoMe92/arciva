import { expect, it } from 'vitest'
import type { AssetListItem } from '../../../shared/api/assets'
import { mergeChanges, stackPairs, waitingLast } from '../photoChanges'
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
