import { expect, it } from 'vitest'
import { DraftSize, PixelCache, previewBudget } from '../previewMemory'

it('charges inputs and results to one budget, touching a hit and replacing a previous result', () => {
  const cache = new PixelCache<number>(12)
  cache.put('a', 1, 5)
  cache.put('result:a', 2, 6)
  expect(cache.get('a')).toBe(1)
  cache.put('b', 3, 2)
  expect(cache.has('result:a')).toBe(false)
  cache.put('a', 4, 10)
  expect(cache.get('b')).toBe(3)
  cache.put('large', 5, 13)
  expect(cache.has('a')).toBe(false)
  expect(cache.get('large')).toBe(5)
})

it('bounds decoded pixels also on a phone that reports no memory size', () => {
  expect([1, undefined, 32].map((gib) => previewBudget(true, gib) / 2 ** 20)).toEqual([24, 48, 96])
})

it('adapts to sustained frame times, with limits in either direction', () => {
  const size = new DraftSize(2)
  size.observe(200)
  size.observe(25)
  expect(size.edge).toBe(640)
  for (let i = 0; i < 30; i++) size.observe(80)
  expect(size.edge).toBe(512)
  for (let i = 0; i < 100; i++) size.observe(10)
  expect(size.edge).toBe(960)
})
