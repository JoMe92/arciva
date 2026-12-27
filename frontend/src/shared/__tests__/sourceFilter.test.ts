import { beforeEach, expect, it } from 'vitest'
import { NO_PAPERS, rememberedSource, rememberSource, showsSource } from '../sourceFilter'

beforeEach(() => localStorage.clear())

it('decides like the server which photos are shown', () => {
  const camera = { source: null, kind: null }
  const unsorted = { source: 'phone', kind: null }
  const letter = { source: 'phone', kind: 'document' }
  const taken = { source: 'not-phone', kind: 'document' }
  const lost = { source: 'unknown', kind: null }
  const all = [camera, unsorted, letter, taken, lost]
  const shown = (filter?: Parameters<typeof showsSource>[0]) =>
    all.filter((photo) => showsSource(filter, photo))
  expect(shown()).toEqual(all)
  expect(shown('phone')).toEqual([unsorted, letter])
  expect(shown('not-phone')).toEqual([camera, taken, lost])
  expect(shown('unknown')).toEqual([lost])
  expect(shown('phone:document')).toEqual([letter])
  expect(shown('phone:photo')).toEqual([unsorted])
  expect(shown(NO_PAPERS)).toEqual([camera, unsorted, taken, lost])
})

it('does not start with only one kind the next time', () => {
  rememberSource('not-phone')
  rememberSource('phone:screenshot')
  rememberSource('unknown')
  expect(rememberedSource()).toBe('not-phone')
  rememberSource(NO_PAPERS)
  expect(rememberedSource()).toBe(NO_PAPERS)
  rememberSource(undefined)
  expect(rememberedSource()).toBeUndefined()
})
