import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Popover from '../Popover'

const show = (onOpenChange = vi.fn()) => {
  const below = vi.fn()
  render(
    <div onKeyDown={below}>
      <Popover label="3 left" name="Import" button="3" onOpenChange={onOpenChange}>
        {(close) => (
          <button type="button" onClick={close}>
            Show queue
          </button>
        )}
      </Popover>
    </div>
  )
  return { below, onOpenChange, button: screen.getByRole('button', { name: '3 left' }) }
}

it('opens from its button and goes back into it', () => {
  const { below, button, onOpenChange } = show()
  expect(button).toHaveAttribute('title', '3 left')
  for (const close of [
    () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
    () => fireEvent.click(screen.getByRole('dialog').parentElement!),
    () => fireEvent.click(screen.getByRole('button', { name: 'Show queue' })),
  ]) {
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('dialog', { name: 'Import' })).toHaveFocus()
    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    close()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button).toHaveFocus()
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
  }
  // The keys of the page below stay quiet.
  expect(below).not.toHaveBeenCalled()
})

it('stays open while something in it is pressed', () => {
  const { button } = show()
  fireEvent.click(button)
  fireEvent.click(screen.getByRole('dialog'))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('opens above its button if there is no room below', () => {
  const { button } = show()
  const rect = (top: number) =>
    ({ left: 10, right: 60, top, bottom: top + 40, width: 50 }) as DOMRect
  const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(400)
  const place = vi.spyOn(button, 'getBoundingClientRect')
  place.mockReturnValue(rect(window.innerHeight - 100))
  fireEvent.click(button)
  const panel = screen.getByRole('dialog')
  expect(panel).toHaveAttribute('data-above')
  expect(panel.style.bottom).toBe('110px')
  place.mockReturnValue(rect(50))
  fireEvent(window, new Event('resize'))
  expect(panel).not.toHaveAttribute('data-above')
  expect(panel.style.top).toBe('100px')
  height.mockRestore()
})
