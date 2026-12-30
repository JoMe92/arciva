import { expect, it, vi } from 'vitest'
import type { Photo } from '../../types'
import { filmRoll } from '../filmRoll'
import type { FilmKind } from '../types'

it('counts only when asked and transfers to other scans of the same kind in display order', () => {
  const photos = ['c', 'bw', 'digital', 'a', 'slide', 'b'].map((id) => ({ id }) as Photo)
  const kinds = new Map<string, FilmKind>([
    ['a', 'color'],
    ['b', 'color'],
    ['c', 'color'],
    ['bw', 'bw'],
    ['slide', 'slide'],
  ])
  const filmKind = vi.fn((id: string) => kinds.get(id) ?? null)
  const roll = filmRoll(photos, { filmKind })
  expect(filmKind).not.toHaveBeenCalled()
  expect(roll.count('color')).toBe(3)
  expect(roll.count('bw')).toBe(1)
  expect(roll.count('slide')).toBe(1)
  expect(filmKind).toHaveBeenCalledTimes(photos.length)
  expect([...roll.others('color', 'a')]).toEqual(['c', 'b'])
  expect([...roll.others('bw', 'bw')]).toEqual([])

  const selected = filmRoll(photos.slice(0, 3), { filmKind })
  expect(selected.count('color')).toBe(1)
  expect([...selected.others('color', 'a')]).toEqual(['c'])
})
