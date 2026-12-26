import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { QuickFixGroup } from '../components/QuickFixGroup'

afterEach(() => localStorage.clear())

it('remembers an open group also after the language has changed', () => {
  const { unmount } = render(
    <QuickFixGroup name="Curves" title="Curves">
      Content
    </QuickFixGroup>
  )
  expect(screen.queryByText('Content')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Curves' }))
  unmount()
  render(
    <QuickFixGroup name="Curves" title="Gradationskurve">
      Content
    </QuickFixGroup>
  )
  expect(screen.getByText('Content')).toBeInTheDocument()
})
