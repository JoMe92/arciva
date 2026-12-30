import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ListProgress from '../ListProgress'

it('waits before showing progress and keeps the clock out of announcements', () => {
  vi.useFakeTimers()
  try {
    const label = 'Loading the projects…'
    const { rerender, unmount } = render(<ListProgress label={label} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    act(() => vi.advanceTimersByTime(400))
    expect(screen.getByRole('progressbar', { name: label })).not.toHaveAttribute('value')
    expect(screen.getByRole('status')).toHaveTextContent(label)
    act(() => vi.advanceTimersByTime(1600))
    expect(screen.getByText('2 s')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('status')).not.toHaveTextContent('2 s')
    rerender(<ListProgress label={label} loaded={200} total={200} />)
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
