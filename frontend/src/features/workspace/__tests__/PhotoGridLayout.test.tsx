import { act, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { useMayLoad } from '../../../shared/hooks/useFastScroll'
import { PhotoGridLayout, type GridHandle } from '../components/PhotoGridLayout'

const items = Array.from({ length: 5000 }, (_, index) => index)
const tiles = () => screen.getAllByRole('button').map((tile) => Number(tile.textContent))

it('creates only the tiles near the screen', () => {
  render(
    <div data-testid="scroller">
      <PhotoGridLayout items={items} itemKey={Number} minTileWidth={100} gap={0} padding={0}>
        {(item) => <button>{item}</button>}
      </PhotoGridLayout>
    </div>
  )
  // The test browser is 1024×768, so there are 10 columns of 102.4 px.
  expect(tiles()[0]).toBe(0)
  expect(tiles().length).toBeLessThan(400)

  const scroller = screen.getByTestId('scroller')
  expect(parseFloat((scroller.firstElementChild as HTMLElement).style.minHeight)).toBeCloseTo(51200)

  act(() => {
    scroller.scrollTop = 51200 - 768
    fireEvent.scroll(scroller)
  })
  expect(tiles().at(-1)).toBe(4999)
  expect(tiles()[0]).toBeGreaterThan(4500)
})

const Tile = ({ item }: { item: number }) => <button>{useMayLoad() ? item : 'passing'}</button>

it('shows no photos while passing them, and a handle with the date if there is one', () => {
  vi.useFakeTimers()
  render(
    <div>
      <div data-testid="scroller">
        <PhotoGridLayout
          items={items}
          itemKey={Number}
          minTileWidth={100}
          gap={0}
          padding={0}
          dateLabel={(item) => ({ label: `R${item}`, full: `Row ${item}` })}
        >
          {(item) => <Tile item={item} />}
        </PhotoGridLayout>
      </div>
    </div>
  )
  const scroller = screen.getByTestId('scroller')
  Object.defineProperties(scroller, {
    clientHeight: { value: 768 },
    scrollHeight: { value: 51200 },
  })
  act(() => {
    scroller.scrollTop = 20480
    fireEvent.scroll(scroller)
  })
  expect(screen.getAllByText('passing').length).toBeGreaterThan(10)
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Row 2000')
  expect(screen.getByRole('slider')).toHaveTextContent(/^R2000$/)
  act(() => void vi.advanceTimersByTime(200))
  expect(screen.queryByText('passing')).toBeNull()
  expect(screen.getByText('2000')).toBeInTheDocument()
  vi.useRealTimers()
})

it('scrolls to a photo for the keyboard and gives it the focus', () => {
  const handle = createRef<GridHandle>()
  render(
    <div data-testid="scroller">
      <PhotoGridLayout
        items={items}
        itemKey={Number}
        minTileWidth={100}
        gap={0}
        padding={0}
        handle={handle}
      >
        {(item) => <button data-grid-index={item}>{item}</button>}
      </PhotoGridLayout>
    </div>
  )
  const scroller = screen.getByTestId('scroller')
  Object.defineProperty(scroller, 'clientHeight', { value: 768 })
  expect(handle.current?.columns).toBe(10)
  act(() => handle.current?.show(13))
  expect(scroller.scrollTop).toBe(0)
  expect(screen.getByText('13')).toHaveFocus()

  // This tile does not exist yet.
  act(() => {
    handle.current?.show(3000)
    fireEvent.scroll(scroller)
  })
  expect(screen.getByText('3000')).toHaveFocus()
  act(() => {
    handle.current?.show(0)
    fireEvent.scroll(scroller)
  })
  expect(scroller.scrollTop).toBe(0)
})

it('renders only new tiles while it is scrolled', () => {
  const show = vi.fn((item: number) => <button>{item}</button>)
  render(
    <div data-testid="scroller">
      <PhotoGridLayout items={items} itemKey={Number} minTileWidth={100} gap={0} padding={0}>
        {show}
      </PhotoGridLayout>
    </div>
  )
  const scroller = screen.getByTestId('scroller')
  Object.defineProperty(scroller, 'clientHeight', { value: 768 })
  const before = show.mock.calls.map(([item]) => item)
  show.mockClear()
  for (let top = 0; top <= 2000; top += 20)
    act(() => {
      scroller.scrollTop = top
      fireEvent.scroll(scroller)
    })
  const after = show.mock.calls.map(([item]) => item)
  expect(after.length).toBeGreaterThan(0)
  expect(after).toHaveLength(new Set(after).size)
  expect(after.filter((item) => before.includes(item))).toEqual([])
})
