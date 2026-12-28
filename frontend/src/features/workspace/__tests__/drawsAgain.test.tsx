import { render } from '@testing-library/react'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { DetailView, GridView } from '../components/Views'
import type { Photo } from '../types'

const drawn = vi.hoisted(() => vi.fn())
vi.mock('../../../shared/components/GridPicture', () => ({
  PhotoArea: () => null,
  GridPicture: ({ src }: { src: string }) => {
    drawn(src)
    return <img src={src} alt="" />
  },
}))

const photo = (id: string) =>
  ({
    id,
    name: `${id}.jpg`,
    type: 'JPEG',
    tag: 'None',
    status: 'READY',
    thumbSrc: `/${id}.jpg`,
  }) as Photo
const PHOTOS = [photo('one'), photo('two'), photo('three')]

beforeAll(() => {
  // jsdom has no layout and cannot scroll.
  Element.prototype.scrollTo = vi.fn() as typeof Element.prototype.scrollTo
})
beforeEach(() => drawn.mockClear())

it('draws only the photo of the grid again that changed', () => {
  // The functions are new each time, as they are in the project.
  const grid = (items: Photo[], selected: string) => (
    <GridView
      items={items}
      size={160}
      onOpen={() => {}}
      onSelect={() => {}}
      selectedIds={new Set([selected])}
    />
  )
  const { rerender } = render(grid(PHOTOS, 'one'))
  expect(drawn).toHaveBeenCalled()
  drawn.mockClear()
  rerender(grid(PHOTOS, 'two'))
  expect(drawn).not.toHaveBeenCalled()
  rerender(grid([PHOTOS[0], { ...PHOTOS[1], thumbSrc: '/new.jpg' }, PHOTOS[2]], 'two'))
  expect(new Set(drawn.mock.calls.flat())).toEqual(new Set(['/new.jpg']))
})

it('draws no picture of the film strip again for the next photo', () => {
  const strip = (index: number) => (
    <DetailView items={PHOTOS} index={index} setIndex={() => {}} onSelect={() => {}} />
  )
  const { rerender } = render(strip(0))
  expect(drawn).toHaveBeenCalled()
  drawn.mockClear()
  rerender(strip(1))
  expect(drawn).not.toHaveBeenCalled()
})
