import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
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

it.each([true, false])('scrolls a tool into sight when it is opened (less motion: %s)', (still) => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  vi.stubGlobal('matchMedia', () => ({ matches: still }))
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => next())
  render(
    <QuickFixGroup name="Curves" title="Curves">
      Content
    </QuickFixGroup>
  )
  const button = screen.getByRole('button', { name: 'Curves' })
  expect(scroll).not.toHaveBeenCalled()
  fireEvent.click(button)
  expect(scroll).toHaveBeenCalledExactlyOnceWith({
    block: 'nearest',
    behavior: still ? 'auto' : 'smooth',
  })
  expect(scroll.mock.contexts[0]).toContainElement(button)
  fireEvent.click(button)
  expect(scroll).toHaveBeenCalledOnce()
  vi.unstubAllGlobals()
})
