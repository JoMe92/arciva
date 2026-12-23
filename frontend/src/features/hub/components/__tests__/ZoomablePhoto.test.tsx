import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
const transform = () => screen.getByAltText('a.jpg').parentElement!.style.transform

describe('ZoomablePhoto', () => {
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
        onSwipe={onSwipe}
      />
    )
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
    pointer('pointerDown', 1, 300)
    pointer('pointerMove', 1, 200)
    pointer('pointerUp', 1, 200)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(1)

    act(() => ref.current?.zoomBy(2))
    pointer('pointerDown', 1, 100)
    pointer('pointerMove', 1, 1000)
    pointer('pointerUp', 1, 1000)
    expect(onSwipe).toHaveBeenCalledOnce()
    // Up to the edge.
    expect(transform()).toContain('translate3d(200px, 0px, 0) scale(2)')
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
