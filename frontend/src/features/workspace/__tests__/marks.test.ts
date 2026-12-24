import { describe, expect, it } from 'vitest'
import { describeMarks, givesMark, groupMarks, marksBefore } from '../marks'
import type { Photo } from '../types'

const photo = (id: string, values: Partial<Photo> = {}) =>
  ({
    id,
    name: `${id}.jpg`,
    rating: 0,
    tag: 'None',
    picked: false,
    rejected: false,
    ...values,
  }) as Photo

describe('marks', () => {
  it('says what was done', () => {
    const one = [photo('a')]
    expect(describeMarks({ rating: 1 }, one)).toBe('1 star on a.jpg')
    expect(describeMarks({ rating: 4 }, [...one, photo('b')])).toBe('4 stars on 2 photos')
    expect(describeMarks({ rating: 0 }, one)).toBe('stars removed from a.jpg')
    expect(describeMarks({ tag: 'Red' }, one)).toBe('Red label on a.jpg')
    expect(describeMarks({ rejected: true }, one)).toBe('a.jpg rejected')
    expect(describeMarks({ picked: false, rejected: false }, one)).toBe(
      'pick or reject removed from a.jpg'
    )
  })

  it('goes on to the next photo only after a mark was given', () => {
    expect(givesMark({ rejected: true })).toBe(true)
    expect(givesMark({ tag: 'None' })).toBe(false)
    expect(givesMark({ rating: 0 })).toBe(false)
  })

  it('remembers the pick that a rejection ends, and leaves out what does not change', () => {
    const photos = [
      photo('a', { picked: true, rating: 3 }),
      photo('b', { rejected: true }),
      photo('c'),
      photo('d', { picked: true }),
      photo('other', { picked: true }),
    ]
    const before = marksBefore(photos, new Set(['a', 'b', 'c', 'd']), { rejected: true })
    expect(groupMarks(before)).toEqual([
      { ids: ['a', 'd'], patch: { picked: true, rejected: false } },
      { ids: ['c'], patch: { picked: false, rejected: false } },
    ])
  })
})
