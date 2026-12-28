import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EditsComing } from '../components/EditsComing'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('says that the edits are still to come, but only if it takes long', () => {
  render(<EditsComing />)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByRole('status')).toHaveTextContent('Your edits will show in a moment…')
})
