import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ZoomablePhoto, { type ZoomHandle } from '../ZoomablePhoto'

const onSwipe = vi.fn()
const ref = createRef<ZoomHandle>()

function pointer(
  type: 'pointerDown' | 'pointerMove' | 'pointerUp',
  id: number,
  x: number,
  y = 200
) {
  const area = screen.getByTestId('photo-area')
  const event = createEvent[type](area, { button: 0 })
  const values = { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, button: 0 }
  for (const [name, value] of Object.entries(values)) Object.defineProperty(event, name, { value })
  fireEvent(area, event)
}
const tap = (x: number) => {
  pointer('pointerDown', 1, x)
  pointer('pointerUp', 1, x)
}
const track = () => (screen.getByTestId('photo-area').firstElementChild as HTMLElement).style
const transform = () => screen.getByAltText('a.jpg').parentElement!.style.transform

describe('ZoomablePhoto', () => {
  afterEach(() => vi.restoreAllMocks())
  beforeEach(() => {
    onSwipe.mockReset()
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 400, 400)
    )
    render(
      <ZoomablePhoto
        ref={ref}
        assetId="a"
        name="a.jpg"
        preview="/a.jpg"
        width={2000}
        height={2000}
        next={{ id: 'b', src: '/b.jpg' }}
        onSwipe={onSwipe}
      />
    )
  })

  it('takes the same step as a project photo with the zoom buttons', () => {
    const controls = screen.getByRole('group', { name: 'Zoom' })
    expect(controls.closest('.absolute')).toHaveClass('bottom-3', 'right-3')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(transform()).toContain('scale(1.2)')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(transform()).toContain('scale(1)')
  })

  it('can inspect the corners by key or button without changing the photo', () => {
    tap(200)
    tap(200)
    const pan = screen.getByRole('button', { name: 'Move the view' })
    fireEvent.click(pan)
    fireEvent.keyDown(pan, { key: 'ArrowUp' })
    fireEvent.click(screen.getByRole('button', { name: 'Look left' }))
    expect(transform()).toContain('translate3d(200px, 200px, 0) scale(2.5)')
    fireEvent.keyDown(pan, { key: 'ArrowUp' })
    fireEvent.keyDown(pan, { key: 'ArrowLeft' })
    expect(transform()).toContain('translate3d(300px, 300px, 0) scale(2.5)')
    expect(onSwipe).not.toHaveBeenCalled()
  })

  it('zooms to the place of a double tap and back', () => {
    tap(300)
    tap(300)
    // 100 px right of the middle become 250, so the photo moves 150 to the left.
    expect(transform()).toContain('translate3d(-150px, 0px, 0) scale(2.5)')
    tap(300)
    tap(300)
    expect(transform()).toContain('translate3d(0px, 0px, 0) scale(1)')
  })

  it('swipes to another photo only while the whole photo is shown', () => {
    vi.useFakeTimers()
    pointer('pointerDown', 1, 300)
    pointer('pointerMove', 1, 100)
    expect(screen.getByTestId('swipe-next')).toBeInTheDocument()
    expect(track().transform).toBe('translate3d(-200px, 0, 0)')
    pointer('pointerUp', 1, 100)
    expect(onSwipe).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(200))
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(1)
    // The other photo does not come.
    act(() => vi.advanceTimersByTime(1000))
    expect(track().transform).toBe('')
    expect(screen.queryByTestId('swipe-next')).toBeNull()
    vi.useRealTimers()

    act(() => ref.current?.zoomBy(2))
    pointer('pointerDown', 1, 100)
    pointer('pointerMove', 1, 1000)
    pointer('pointerUp', 1, 1000)
    expect(onSwipe).toHaveBeenCalledOnce()
    // Up to the edge.
    expect(transform()).toContain('translate3d(200px, 0px, 0) scale(2)')
  })

  it('gives way where there is no other photo', () => {
    vi.useFakeTimers()
    pointer('pointerDown', 1, 100)
    pointer('pointerMove', 1, 300)
    expect(track().transform).toBe('translate3d(50px, 0, 0)')
    pointer('pointerUp', 1, 300)
    act(() => vi.advanceTimersByTime(1000))
    expect(track().transform).toBe('')
    expect(onSwipe).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('goes on with a second swipe at once', () => {
    pointer('pointerDown', 1, 300)
    pointer('pointerMove', 1, 100)
    pointer('pointerUp', 1, 100)
    pointer('pointerDown', 1, 300)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('follows two fingers, which are no swipe', () => {
    pointer('pointerDown', 1, 150)
    pointer('pointerDown', 2, 250)
    pointer('pointerMove', 1, 100)
    pointer('pointerMove', 2, 300)
    expect(transform()).toContain('translate3d(0px, 0px, 0) scale(2)')
    pointer('pointerUp', 1, 100)
    pointer('pointerUp', 2, 300)
    expect(onSwipe).not.toHaveBeenCalled()
  })
})

it('measures the pixel origin for a partial preview even at fit size', () => {
  const view = (complete: boolean) => (
    <ZoomablePhoto assetId="a" name="a.jpg" preview="/a.jpg" previewComplete={complete} />
  )
  const { rerender } = render(view(true))
  const measure = vi.spyOn(screen.getByTestId('photo-area'), 'getBoundingClientRect')
  rerender(view(true))
  expect(measure).not.toHaveBeenCalled()
  rerender(view(false))
  expect(measure).toHaveBeenCalled()
})

it('loads only one copy of a shared neighbour after the open photo, until the last viewer leaves', () => {
  const started: HTMLImageElement[] = []
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        const img = document.createElement('img')
        started.push(img)
        return img
      }
    }
  )
  try {
    const viewer = (id: string) =>
      render(
        <ZoomablePhoto
          assetId={id}
          name={id}
          preview={`/${id}.jpg`}
          next={{ id: 'next', src: '/next.jpg' }}
        />
      )
    const a = viewer('first')
    const b = viewer('second')
    expect(started).toHaveLength(0)
    for (const id of ['first', 'second']) {
      const img = screen.getByAltText(id)
      expect(img).toHaveAttribute('fetchpriority', 'high')
      Object.defineProperties(img, {
        naturalWidth: { value: 2048 },
        naturalHeight: { value: 1024 },
      })
      fireEvent.load(img)
    }
    expect(started).toHaveLength(1)
    expect(started[0].fetchPriority).toBe('low')
    a.unmount()
    expect(started[0]).toHaveAttribute('src', '/next.jpg')
    b.unmount()
    expect(started[0]).not.toHaveAttribute('src')
  } finally {
    vi.unstubAllGlobals()
  }
})
