import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import TimelineHandle from '../TimelineHandle'

const setup = (scrollTop: number) => {
  const onScrollTo = vi.fn()
  render(
    <TimelineHandle
      scrollTop={scrollTop}
      scrollHeight={10500}
      clientHeight={500}
      label="May 2024"
      onScrollTo={onScrollTo}
    />
  )
  return { onScrollTo, handle: screen.getByRole('slider', { name: 'Go to date' }) }
}

it('names the date and the position', () => {
  const { handle } = setup(2500)
  expect(handle).toHaveAttribute('aria-valuetext', 'May 2024')
  expect(handle).toHaveAttribute('aria-valuenow', '25')
})

it('can be used with the keyboard', () => {
  const { handle, onScrollTo } = setup(2500)
  for (const key of ['Home', 'End', 'ArrowDown', 'PageUp', 'a']) fireEvent.keyDown(handle, { key })
  expect(onScrollTo.mock.calls).toEqual([[0], [10000], [2750], [1000]])
})
