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
