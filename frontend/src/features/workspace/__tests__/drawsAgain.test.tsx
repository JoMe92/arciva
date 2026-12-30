import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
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
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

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

it.each([false, true])(
  'keeps the viewer in place between centred photos (compact %s)',
  (compact) => {
    const observe = vi.spyOn(ResizeObserver.prototype, 'observe')
    const view = (index: number, zoom = 1) => (
      <DetailView
        items={PHOTOS}
        index={index}
        compact={compact}
        setIndex={vi.fn()}
        showFilmstrip={false}
        zoom={zoom}
      />
    )
    const { rerender } = render(view(0))
    const viewer = observe.mock.calls.find(([node]) =>
      node.contains(screen.getByRole('img', { name: 'one.jpg' }))
    )![0]
    const measure = vi.spyOn(viewer, 'getBoundingClientRect')
    observe.mockClear()
    rerender(view(1))
    expect(screen.getByRole('img', { name: 'two.jpg' })).toBeInTheDocument()
    expect(observe).not.toHaveBeenCalledWith(viewer)
    expect(measure).not.toHaveBeenCalled()

    rerender(view(1, 2))
    expect(measure).toHaveBeenCalled()
    // A centred photo at the same zoom needs no second pass to reset its position.
    measure.mockClear()
    rerender(view(2, 2))
    expect(measure).toHaveBeenCalledOnce()

    rerender(view(3))
    rerender(view(2))
    expect(
      observe.mock.calls.some(([node]) =>
        node.contains(screen.getByRole('img', { name: 'three.jpg' }))
      )
    ).toBe(true)
  }
)

it('recentres a zoomed photo and ends the drag when stepping to the next photo', () => {
  vi.stubGlobal('ResizeObserver', undefined)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 400, 400)
  )
  const view = (index: number) => (
    <DetailView items={PHOTOS} index={index} zoom={2} setIndex={vi.fn()} showFilmstrip={false} />
  )
  const { container, rerender } = render(view(0))
  const area = container.querySelector<HTMLElement>('[style*="cursor: grab"]')!
  area.setPointerCapture = vi.fn()
  const transform = () => area.querySelector<HTMLElement>('[style*="translate3d"]')!.style.transform
  const centre = transform()
  fireEvent.pointerDown(area, { pointerId: 1, button: 0, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 140, clientY: 120 })
  expect(transform()).toContain('translate3d(40px, 20px, 0)')
  rerender(view(1))
  expect(area.style.cursor).toBe('grab')
  expect(transform()).toBe(centre)
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 180, clientY: 130 })
  expect(transform()).toBe(centre)
})
