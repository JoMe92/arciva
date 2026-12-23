import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newPlace, type GridPlace } from '../gridPlace'
import { useKeepPlace } from '../hooks/useKeepPlace'
import { useKeptView } from '../hooks/useKeptView'
import { usePinchColumns } from '../hooks/usePinchColumns'
import { namedThumbSize, setThumbSize, thumbSizeFor, useThumbSize } from '../thumbSize'

afterEach(cleanup)

const PORTRAIT = { columns: 3, stride: 100, offset: 0 }
type Props = { layout: typeof PORTRAIT; listKey?: string; open?: number }
const LANDSCAPE = { columns: 7, stride: 120, offset: 0 }

describe('place in a grid', () => {
  let scroller: HTMLDivElement
  let place: { current: GridPlace }
  /** The end of the list. Browsers do not scroll beyond it. */
  let end: number
  beforeEach(() => {
    scroller = document.createElement('div')
    place = { current: newPlace() }
    end = 1e6
    let top = 0
    Object.defineProperties(scroller, {
      clientHeight: { value: 500 },
      scrollTop: { get: () => top, set: (value) => void (top = Math.min(end, value)) },
    })
  })
  const grid = () =>
    renderHook(
      (props: Props) =>
        useKeepPlace(scroller, {
          ...props.layout,
          place,
          ready: true,
          listKey: props.listKey ?? '',
          open: props.open,
        }),
      { initialProps: { layout: PORTRAIT } as Props }
    )
  const scroll = (top: number) => {
    scroller.scrollTop = top
    fireEvent.scroll(scroller)
  }

  it('shows the same photo after turning the phone, and the same view after turning back', () => {
    const { rerender } = grid()
    scroll(7010) // Photo 210 is the first one.
    rerender({ layout: LANDSCAPE })
    expect(scroller.scrollTop).toBeCloseTo(30 * 120 + 12)
    fireEvent.scroll(scroller)
    rerender({ layout: PORTRAIT })
    expect(scroller.scrollTop).toBeCloseTo(7010)
  })

  it('counts from the first photo that shows more than half', () => {
    const { rerender } = grid()
    scroll(6980)
    rerender({ layout: LANDSCAPE })
    expect(scroller.scrollTop).toBeCloseTo(30 * 120 - 24)
  })

  it('stays at the start, and starts there with another list', () => {
    const { rerender } = grid()
    rerender({ layout: LANDSCAPE })
    expect(scroller.scrollTop).toBe(0)
    scroll(5000)
    rerender({ layout: LANDSCAPE, listKey: 'other' })
    expect(place.current.anchor).toBeNull()
  })

  it('returns to its place once enough photos are loaded', () => {
    place.current.anchor = { index: 210, rows: 0, at: 0 }
    end = 300
    const { rerender } = grid()
    expect(scroller.scrollTop).toBe(300)
    fireEvent.scroll(scroller)
    end = 1e6
    rerender({ layout: PORTRAIT })
    expect(scroller.scrollTop).toBe(7000)
  })

  it('shows the photo that was open last, but only moves if it has to', () => {
    const { rerender } = grid()
    scroll(1000)
    rerender({ layout: PORTRAIT, open: 33 })
    rerender({ layout: PORTRAIT })
    expect(scroller.scrollTop).toBe(1000)
    rerender({ layout: PORTRAIT, open: 90 })
    expect(scroller.scrollTop).toBe(1000)
    rerender({ layout: PORTRAIT })
    expect(scroller.scrollTop).toBe(3000 + 50 - 250)
  })

  it('changes the columns with two fingers, even if the photos below them disappear', () => {
    setThumbSize(100)
    const photo = scroller.appendChild(document.createElement('button'))
    const { result, rerender } = renderHook(
      ({ columns }: { columns: number }) => {
        usePinchColumns(scroller, {
          columns,
          stride: 104,
          offset: 0,
          width: 308,
          gap: 4,
          place,
          enabled: true,
        })
        return useThumbSize()
      },
      { initialProps: { columns: 3 } }
    )
    const fingers = (distance: number) => ({
      touches: [-1, 1].map((side) => ({
        clientX: 156 + (side * distance) / 2,
        clientY: 260,
        target: photo,
      })),
    })
    scroller.scrollTop = 1040
    fireEvent.touchStart(photo, fingers(200))
    fireEvent.touchMove(photo, fingers(180))
    expect(result.current).toBe(100)
    photo.remove()
    fireEvent.touchMove(photo, fingers(120))
    expect(Math.floor((308 + 4) / (result.current + 4))).toBe(5)
    // The second column of the row in the middle.
    expect(place.current.anchor).toEqual({ index: 37, rows: 0.5, at: 260 })
    rerender({ columns: 5 })
    fireEvent.touchEnd(photo, { touches: [] })
    fireEvent.touchMove(photo, fingers(400))
    expect(Math.floor((308 + 4) / (result.current + 4))).toBe(5)
  })
})

describe('size of thumbnails', () => {
  it('fits the number of columns and stays within its limits', () => {
    for (const columns of [2, 3, 4, 5, 6]) {
      const size = thumbSizeFor(columns, 386, 4)
      expect(Math.floor((386 + 4) / (size + 4))).toBe(columns)
    }
    expect(thumbSizeFor(40, 386, 4)).toBe(56)
    act(() => setThumbSize(1000))
    expect(renderHook(useThumbSize).result.current).toBe(240)
    expect([64, 96, 170].map(namedThumbSize)).toEqual(['small', 'medium', 'large'])
  })
})

it('remembers the view of a page until somebody logs in', () => {
  const client = new QueryClient()
  const visit = (view: string) => {
    const { result, unmount } = renderHook(() => useKeptView<string>('library'), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    })
    const [last, readRef] = result.current
    readRef.current = () => view
    unmount()
    return last
  }
  expect(visit('first')).toBeUndefined()
  expect(visit('second')).toBe('first')
  client.clear()
  expect(visit('third')).toBeUndefined()
})
