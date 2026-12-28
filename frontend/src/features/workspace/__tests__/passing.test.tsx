import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { DetailView } from '../components/Views'
import { noteLoaded, waitFor } from '../passing'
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
const view = (index: number) => <DetailView items={PHOTOS} index={index} setIndex={() => {}} />
const large = () =>
  PHOTOS.filter(({ previewSrc }) => document.querySelector(`img[src="${previewSrc}"]`)).map(
    ({ id }) => id
  )
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeAll(() => {
  // jsdom has no layout and cannot scroll.
  Element.prototype.scrollTo = vi.fn() as typeof Element.prototype.scrollTo
})
beforeEach(() => void vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('loads the large file at once for one key, and only the last one of several', async () => {
  const { rerender, getByRole } = render(view(0))
  await pass(1000)
  rerender(view(1))
  expect(large()).toEqual(['two'])

  await pass(80)
  rerender(view(2))
  // The small picture holds the place.
  expect(large()).toEqual([])
  expect(getByRole('img', { name: 'three.jpg' })).toHaveStyle({
    backgroundImage: 'url("/three-small.jpg")',
  })
  await pass(80)
  rerender(view(3))
  await pass(140)
  expect(large()).toEqual([])
  await pass(20)
  expect(large()).toEqual(['four'])
  fireEvent.load(getByRole('img', { name: 'four.jpg' }))
})

it('does not wait for a file that is here already', async () => {
  const { rerender } = render(view(0))
  await pass(1000)
  noteLoaded('/three.jpg')
  rerender(view(1))
  await pass(80)
  rerender(view(2))
  expect(large()).toEqual(['three'])
})

it('asks nothing about a photo that has been left', async () => {
  const signal = new AbortController().signal
  await waitFor('a', signal)
  const left = new AbortController()
  const asked = waitFor('b', left.signal)
  left.abort()
  await expect(asked).rejects.toThrow()
})
