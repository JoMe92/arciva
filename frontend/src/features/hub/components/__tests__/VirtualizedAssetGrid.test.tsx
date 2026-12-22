import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import VirtualizedAssetGrid from '../VirtualizedAssetGrid'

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

const grid = (onScrollMetrics: () => void) => (
  <VirtualizedAssetGrid
    items={Array.from({ length: 100 }, (_, index) => index)}
    viewMode="grid"
    rowHeight={100}
    columnWidth={100}
    gap={0}
    renderItem={(item, passing) => <p key={item}>{passing ? 'placeholder' : `photo ${item}`}</p>}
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
