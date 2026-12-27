import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import VirtualizedAssetGrid from '../VirtualizedAssetGrid'
import { useMayLoad } from '../../../../shared/hooks/useFastScroll'
import { nextIndex } from '../../../../shared/hooks/useGridFocus'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const Tile = ({ item }: { item: number }) => <p>{useMayLoad() ? `photo ${item}` : 'placeholder'}</p>
const grid = (onScrollMetrics: () => void) => (
  <VirtualizedAssetGrid
    items={Array.from({ length: 100 }, (_, index) => index)}
    viewMode="grid"
    rowHeight={100}
    columnWidth={100}
    gap={0}
    itemKey={(item) => item}
    renderItem={(item) => <Tile item={item} />}
    onScrollMetrics={onScrollMetrics}
  />
)

const scrollFast = (container: HTMLElement) => {
  const list = container.querySelector('.overflow-y-auto')!
  list.scrollTop = 5000
  fireEvent.scroll(list)
}

it('loads photos only once the list stands still', () => {
  const { container } = render(grid(vi.fn()))
  scrollFast(container)
  expect(screen.getAllByText('placeholder')).not.toHaveLength(0)
  act(() => void vi.advanceTimersByTime(200))
  expect(screen.queryByText('placeholder')).toBeNull()
})

it('shows photos again if the page changes while scrolling', () => {
  const { container, rerender } = render(grid(vi.fn()))
  scrollFast(container)
  expect(screen.getAllByText('placeholder')).not.toHaveLength(0)
  rerender(grid(vi.fn()))
  act(() => void vi.advanceTimersByTime(200))
  expect(screen.queryByText('placeholder')).toBeNull()
})

it('renders only new tiles while the list is scrolled', () => {
  const renderItem = vi.fn((item: number) => <p>{item}</p>)
  const { container } = render(
    <VirtualizedAssetGrid
      items={Array.from({ length: 1000 }, (_, index) => index)}
      viewMode="grid"
      rowHeight={100}
      columnWidth={100}
      gap={0}
      itemKey={(item) => item}
      renderItem={renderItem}
    />
  )
  const list = container.querySelector('.overflow-y-auto')!
  Object.defineProperty(list, 'clientHeight', { value: 800 })
  const before = new Set(renderItem.mock.calls.map(([item]) => item))
  renderItem.mockClear()
  for (let top = 0; top <= 2000; top += 20) {
    list.scrollTop = top
    fireEvent.scroll(list)
  }
  expect(screen.getByText('20')).toBeInTheDocument()
  const rendered = renderItem.mock.calls.map(([item]) => item)
  expect(rendered).toHaveLength(new Set(rendered).size)
  expect(rendered.filter((item) => before.has(item))).toEqual([])
})

const keyGrid = (onKeySelect: (item: number, from?: number) => void) => (
  <VirtualizedAssetGrid
    items={Array.from({ length: 100 }, (_, index) => index)}
    viewMode="grid"
    rowHeight={100}
    columnWidth={100}
    gap={0}
    itemKey={(item) => item}
    renderItem={(item) => <button type="button">{`photo ${item}`}</button>}
    onKeySelect={onKeySelect}
  />
)

it('moves from photo to photo with the keys, also to one that is not on the page yet', () => {
  const { container } = render(keyGrid(vi.fn()))
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })
  act(() => screen.getByText('photo 0').focus())
  press('ArrowRight')
  expect(screen.getByText('photo 1')).toHaveFocus()
  expect(screen.getByText('photo 1')).toHaveAttribute('tabindex', '0')
  expect(screen.getByText('photo 0')).toHaveAttribute('tabindex', '-1')
  press('End')
  // The browser tells the grid that it moved.
  fireEvent.scroll(container.querySelector('.overflow-y-auto')!)
  act(() => void vi.advanceTimersByTime(200))
  expect(screen.getByText('photo 99')).toHaveFocus()
})

it('selects with Space and with Shift', () => {
  const onKeySelect = vi.fn()
  render(keyGrid(onKeySelect))
  act(() => screen.getByText('photo 0').focus())
  fireEvent.keyDown(document.activeElement!, { key: ' ' })
  expect(onKeySelect).toHaveBeenLastCalledWith(0)
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown', shiftKey: true })
  expect(onKeySelect).toHaveBeenLastCalledWith(1, 0)
})

it('goes down into a last row that is shorter', () => {
  const grid = { count: 8, columns: 5 }
  expect(nextIndex('ArrowDown', 4, grid)).toBe(7)
  expect(nextIndex('ArrowDown', 6, grid)).toBe(6)
  expect(nextIndex('ArrowUp', 6, grid)).toBe(1)
  expect(nextIndex('a', 6, grid)).toBeNull()
})
