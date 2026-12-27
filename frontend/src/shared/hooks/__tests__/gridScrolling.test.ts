import { act, renderHook } from '@testing-library/react'
import { useFastScroll } from '../useFastScroll'
import { useVisibleRange } from '../useVisibleRange'

/** An element of 800 px, with rows of 200 px in it. */
function newScroller() {
  const scroller = document.createElement('div')
  Object.defineProperty(scroller, 'clientHeight', { value: 800 })
  const scrollTo = (top: number) =>
    act(() => {
      scroller.scrollTop = top
      scroller.dispatchEvent(new Event('scroll'))
    })
  return { scroller, scrollTo }
}

it('prepares more rows where the list moves than behind it', () => {
  const { scroller, scrollTo } = newScroller()
  const { result } = renderHook(() => useVisibleRange(scroller, { count: 1000, stride: 200 }))
  const spare = (top: number) => ({
    before: top / 200 - result.current.start,
    after: result.current.end - (top + 800) / 200,
  })
  const size = () => result.current.end - result.current.start

  for (let top = 0; top <= 20000; top += 100) scrollTo(top)
  expect(spare(20000).after).toBeGreaterThanOrEqual(7)
  expect(spare(20000).before).toBeLessThanOrEqual(2)
  const tiles = size()

  // A small step back changes nothing.
  scrollTo(19900)
  expect(spare(19900).after).toBeGreaterThanOrEqual(7)

  for (let top = 19800; top >= 10000; top -= 100) scrollTo(top)
  expect(spare(10000).before).toBeGreaterThanOrEqual(7)
  expect(spare(10000).after).toBeLessThanOrEqual(3)
  expect(size()).toBe(tiles)
})

describe('scrolling fast', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  /** Moves for a second, with 60 steps. */
  const scroll = (scrollTo: (top: number) => void, from: number, screens: number) => {
    for (let step = 1; step <= 60; step++) {
      act(() => void vi.advanceTimersByTime(1000 / 60))
      scrollTo(from + (screens * 800 * step) / 60)
    }
  }

  it('is known by the speed, and ends before the list stands still', () => {
    const { scroller, scrollTo } = newScroller()
    const { result } = renderHook(() => useFastScroll(scroller))
    scroll(scrollTo, 0, 3)
    expect(result.current.now).toBe(false)
    // Images still load, but drawing the edits would cost frames.
    expect(result.current.edits.now).toBe(true)
    scroll(scrollTo, 2400, 10)
    expect(result.current.now).toBe(true)
    scroll(scrollTo, 10400, 1)
    expect(result.current.now).toBe(false)
    expect(result.current.edits.now).toBe(false)
  })

  it('ends when the list stands still', () => {
    const { scroller, scrollTo } = newScroller()
    const { result } = renderHook(() => useFastScroll(scroller))
    scroll(scrollTo, 0, 10)
    expect(result.current.now).toBe(true)
    act(() => void vi.advanceTimersByTime(200))
    expect(result.current.now).toBe(false)
    expect(result.current.edits.now).toBe(false)
  })
})
