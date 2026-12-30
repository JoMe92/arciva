import { act, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { DetailView } from '../components/Views'
import { ImageHistory, RecentImages } from '../../../shared/recentImages'
import { pauseFor, waitFor } from '../passing'
import type { Photo } from '../types'

const PHOTOS = ['one', 'two', 'three', 'four'].map(
  (id) =>
    ({
      id,
      name: `${id}.jpg`,
      type: 'JPEG',
      tag: 'None',
      status: 'READY',
      thumbSrc: `/${id}-small.jpg`,
      previewSrc: `/${id}.jpg`,
    }) as Photo
)
const history = new RecentImages('a')
const view = (index: number) => (
  <ImageHistory value={history}>
    <DetailView items={PHOTOS} index={index} setIndex={() => {}} />
  </ImageHistory>
)
const large = () =>
  PHOTOS.filter(({ previewSrc }) => document.querySelector(`img[src="${previewSrc}"]`)).map(
    ({ id }) => id
  )
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeAll(() => {
  // jsdom has no layout and cannot scroll.
  Element.prototype.scrollTo = vi.fn() as typeof Element.prototype.scrollTo
})
// Each test starts long after the keys of the one before.
let start = 0
beforeEach(() => {
  vi.useFakeTimers()
  vi.advanceTimersByTime((start += 60_000))
})
afterEach(() => vi.useRealTimers())

it('loads the large file at once for one key, and only the last one of several', async () => {
  const { rerender, container } = render(view(0))
  await pass(1000)
  rerender(view(1))
  expect(large()).toEqual(['two'])

  await pass(80)
  rerender(view(2))
  // The small picture holds the place.
  expect(large()).toEqual([])
  expect(container.querySelector('span[role="img"][aria-label="three.jpg"]')).toHaveStyle({
    backgroundImage: 'url("/three-small.jpg")',
  })
  await pass(80)
  rerender(view(3))
  await pass(140)
  expect(large()).toEqual([])
  await pass(20)
  expect(large()).toEqual(['four'])
})

it('does not wait for a file that is here already', async () => {
  const { rerender } = render(view(0))
  await pass(1000)
  history.note('/three.jpg')
  rerender(view(1))
  await pass(80)
  rerender(view(2))
  expect(large()).toEqual(['three'])
})

it('asks nothing about a photo that has been left', async () => {
  await waitFor('a', new AbortController().signal)
  const left = new AbortController()
  const asked = waitFor('b', left.signal)
  left.abort()
  await expect(asked).rejects.toBe(left.signal.reason)
})

it('does not wait longer when the time of day is set back', async () => {
  pauseFor('c')
  await pass(80)
  expect(pauseFor('d')).toBe(150)
  vi.setSystemTime(Date.now() - 3_600_000)
  expect(pauseFor('d')).toBe(150)
  await pass(150)
  expect(pauseFor('d')).toBe(0)
})
