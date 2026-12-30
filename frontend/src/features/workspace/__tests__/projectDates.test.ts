import { expect, it } from 'vitest'
import { scaleOf } from '../../../shared/dateScale'
import { buildDateTree, calendarScale } from '../projectDates'
import type { Photo } from '../types'

const photo = (id: string, capturedAt: string | null, fields: Partial<Photo> = {}) =>
  ({ id, capturedAt, ...fields }) as Photo

it('counts local days once per uploaded photo, including repeated times and unknown dates', () => {
  const leap = '2024-02-29T10:00'
  const tree = buildDateTree([
    photo('missing', leap, { metadataWarnings: ['NOT_UPLOADED'] }),
    photo('same', leap),
    photo('later', '2024-02-29T23:59'),
    photo('march', null, { uploadedAt: '2024-03-29T12:00' }),
    photo('previous', null, { date: '2023-03-29T12:00' }),
    photo('none', null),
    photo('invalid', 'bad'),
  ])
  expect(tree.years.map(({ id, count }) => [id, count])).toEqual([
    ['2024', 3],
    ['2023', 1],
    ['unknown', 2],
  ])
  expect(tree.years[0].months.map(({ id, count }) => [id, count])).toEqual([
    ['2024__03', 1],
    ['2024__02', 2],
  ])
  expect(tree.years[0].months[1].days[0]).toMatchObject({
    id: '2024__02__29',
    parentMonthId: '2024__02',
    count: 2,
  })
  expect(tree.photoKeyMap.get('missing')).toBe('2024__02__29')
  expect(tree.photoKeyMap.get('previous')).toBe('2023__03__29')
  expect(tree.photoKeyMap.get('none')).toBe('unknown__unknown__unknown')
  expect(tree.photoKeyMap.get('invalid')).toBe(tree.photoKeyMap.get('none'))
})

it('groups timestamps by local time even across midnight and a change of offset', () => {
  const first = '2026-01-01T00:15:00+02:00'
  const second = '2025-12-31T22:15:00Z'
  const tree = buildDateTree([photo('first', first), photo('second', second)])
  expect(tree.photoKeyMap.get('first')).toBe(tree.photoKeyMap.get('second'))
  expect(tree.years[0].months[0].days[0].count).toBe(2)
})

it.each([
  { dates: [] },
  { dates: [null, 'bad'] },
  { dates: ['2025-02-01T03:00', null, '2025-02-01T12:00'] },
  { dates: ['2025-02-02T03:00', '2025-02-01T12:00', 'bad'] },
  { dates: ['2025-02-01T03:00', '2025-03-01T12:00'] },
  { dates: ['2024-02-01T03:00', '2025-02-01T12:00', null] },
])('matches the date handle for $dates', ({ dates }) => {
  const photos = dates.map((date, i) => photo(String(i), date))
  const tree = buildDateTree(photos)
  expect(calendarScale(tree.years)).toBe(scaleOf(photos, (item) => item.capturedAt))
})
