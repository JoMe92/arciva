import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import VirtualizedAssetGrid from '../VirtualizedAssetGrid'
import { useMayLoad } from '../../../../shared/hooks/useFastScroll'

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
