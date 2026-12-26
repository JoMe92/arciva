import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import TimelineHandle from '../TimelineHandle'

const setup = (scrollTop: number, edge?: number) => {
  const onScrollTo = vi.fn()
  render(
    <TimelineHandle
      scrollTop={scrollTop}
      scrollHeight={10500}
      clientHeight={500}
      label="Tue 18"
      valueText="18 May 2024"
      edge={edge}
      onScrollTo={onScrollTo}
    />
  )
  return { onScrollTo, handle: screen.getByRole('slider', { name: 'Go to date' }) }
}

it('shows the short date, and names the whole one and the position', () => {
  const { handle } = setup(2500)
  expect(handle).toHaveTextContent(/^Tue 18$/)
  expect(handle).toHaveAttribute('aria-valuetext', '18 May 2024')
  expect(handle).toHaveAttribute('aria-valuenow', '25')
})

it('is a light pill of the design system beside the scrollbar, not on it', () => {
  const { handle } = setup(2500, 15)
  expect(handle.parentElement).toHaveStyle({ right: '15px' })
  // The touch area stays 44 px high, the pill in it is lower.
  expect(handle).toHaveStyle({ height: '44px' })
  const pill = handle.firstElementChild
  expect(pill).toHaveClass('h-control-compact', 'border-border', 'bg-surface', 'shadow-raised')
  expect(pill?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  expect(handle.outerHTML).not.toMatch(/bg-\[var\(--text|shadow-lg|z-10/)
})

it('shows that it is held while it is dragged', () => {
  const { handle, onScrollTo } = setup(2500)
  handle.setPointerCapture = vi.fn()
  const track = handle.parentElement as HTMLElement
  track.getBoundingClientRect = () => ({ top: 0, height: 544 }) as DOMRect
  fireEvent.pointerDown(handle, { pointerId: 1, clientY: 0 })
  expect(handle.firstElementChild).toHaveClass('bg-surface-hover')
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 250 })
  expect(onScrollTo).toHaveBeenLastCalledWith(5000)
  fireEvent.pointerUp(handle, { pointerId: 1 })
  expect(handle.firstElementChild).toHaveClass('bg-surface')
})

it('can be used with the keyboard', () => {
  const { handle, onScrollTo } = setup(2500)
  for (const key of ['Home', 'End', 'ArrowDown', 'PageUp', 'a']) fireEvent.keyDown(handle, { key })
  expect(onScrollTo.mock.calls).toEqual([[0], [10000], [2750], [1000]])
})
