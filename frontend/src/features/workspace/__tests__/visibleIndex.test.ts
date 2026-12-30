import { expect, it } from 'vitest'
import { stackPairs } from '../photoChanges'
import { indexPhotos, orderPhotos } from '../projectIndex'
import { createVisibleIndex } from '../visibleIndex'
import type { Photo } from '../types'

const photo = (id: string): Photo => ({
  id,
  name: id + '.jpg',
  type: 'JPEG',
  rating: 0,
  rejected: false,
  tag: 'None',
  status: 'READY',
  placeholderRatio: '3x2',
  isPreview: false,
  previewOrder: null,
  date: '2025-01-03T12:00:00',
  onPhone: true,
  thumbSrc: '/' + id,
  picked: false,
  metadataWarnings: [],
})

it('shares project positions when all files are visible, including after clearing a filter', () => {
  const files = [photo('a'), photo('b'), photo('c')]
  const project = indexPhotos(files)
  const index = createVisibleIndex()
  const all = index(stackPairs(files, project), null)
  expect(all.positions).toBe(project.positions)

  const filtered = index([files[2], files[0]], null)
  expect([...filtered.positions]).toEqual([
    ['c', 0],
    ['a', 1],
  ])
  expect(index(files, null).positions).toBe(project.positions)

  const ordered = orderPhotos(files, ['c', 'b', 'a'])
  const sorted = index(ordered, null)
  expect(sorted.positions).toBe(indexPhotos(ordered).positions)
  expect(sorted.positions.get('c')).toBe(0)
  expect(all.positions.get('c')).toBe(2)
  expect(all.positions.get('b')).toBe(1)
})

it('indexes collapsed pairs in display order without moving the project files', () => {
  const jpeg = { ...photo('jpg'), pairId: 'p', pairedAssetId: 'raw' }
  const raw = { ...photo('raw'), type: 'RAW' as const, pairId: 'p', pairedAssetId: 'jpg' }
  const files = [jpeg, photo('single'), raw]
  const project = indexPhotos(files)
  const index = createVisibleIndex()
  const grouped = index(stackPairs(files, project), null)
  expect([...grouped.positions]).toEqual([
    ['single', 0],
    ['raw', 1],
  ])
  expect(grouped.smallPictures).toEqual(['/single', '/raw'])
  expect(index(files, null).positions).toBe(project.positions)
  expect(project.positions.get('raw')).toBe(2)
})

it('keeps positions and thumbnail paths across marks and counts each new pick once', () => {
  const index = createVisibleIndex()
  const photos = [photo('a'), photo('b'), photo('c')]
  const before = index(photos, 'auto')
  const picked = photos.map((p) => ({ ...p, picked: true }))
  const all = index(picked, 'auto')
  expect(all.picked).toBe(3)
  const next = index([photos[0], picked[1], { ...picked[2], rating: 5 }], 'auto')
  expect(next.positions).toBe(before.positions)
  expect(next.smallPictures).toBe(before.smallPictures)
  expect(next.picked).toBe(2)
  expect(before.picked).toBe(0)
  expect(all.picked).toBe(3)
})

it('follows changes of order, visible membership, thumbnails and availability', () => {
  const index = createVisibleIndex()
  const a = photo('a')
  const b = photo('b')
  const first = index([a, b], 'auto')
  expect(first.hasServerPhotos).toBe(false)
  expect(index([b, a], 'auto').positions.get('a')).toBe(1)
  const other = index([b, photo('c')], 'auto')
  expect([...other.positions.keys()]).toEqual(['b', 'c'])
  const renewed = index([{ ...b, thumbSrc: '/new' }, photo('c')], 'auto')
  expect(renewed.smallPictures).toEqual(['/new', '/c'])
  const server = index(
    renewed.photos.map((p) => ({ ...p, onPhone: false })),
    'auto'
  )
  expect(server.hasServerPhotos).toBe(true)
  const missing = { ...server.photos[0], metadataWarnings: ['NOT_UPLOADED'] }
  expect(index([missing, server.photos[1]], 'auto').missingCount).toBe(1)
  expect(first.smallPictures).toEqual(['/a', '/b'])
  expect(index([], 'auto').positions.size).toBe(0)
})

it('updates the date handle after a correction, a day filter or a change of order', () => {
  const index = createVisibleIndex()
  const a = photo('a')
  const b = photo('b')
  expect(index([a, b], 'auto').dateScale).toBe('time')
  const corrected = [a, { ...b, capturedAt: '2024-12-31T12:00:00' }]
  expect(index(corrected, 'auto').dateScale).toBe('monthAndYear')
  expect(index(corrected, 'time').dateScale).toBe('time')
  expect(index(corrected, null).dateScale).toBeNull()
  expect(index(corrected, 'auto').dateScale).toBe('monthAndYear')
})
