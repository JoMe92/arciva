import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import DeleteQuestion from '../DeleteQuestion'

const show = (busy = false) => {
  const onDelete = vi.fn()
  const onKeep = vi.fn()
  render(
    <DeleteQuestion
      deleteLabel="Delete"
      deleteName="Delete Warm for good"
      busy={busy}
      onDelete={onDelete}
      onKeep={onKeep}
    >
      “Warm” will be deleted for good.
    </DeleteQuestion>
  )
  return { onDelete, onKeep }
}

it('asks in a warning, with "Keep" first and the deleting on its right', () => {
  const { onDelete, onKeep } = show()
  expect(screen.getByRole('alert').className).toContain('message--warning')
  expect(screen.getByRole('alert').textContent).toContain('“Warm” will be deleted for good.')
  const [keep, remove] = screen.getAllByRole('button')
  expect(keep.textContent).toBe('Keep')
  expect(remove.getAttribute('aria-label')).toBe('Delete Warm for good')
  fireEvent.click(keep)
  expect(onKeep).toHaveBeenCalledOnce()
  fireEvent.click(remove)
  expect(onDelete).toHaveBeenCalledOnce()
})

it('never fills the deleting, and gives the focus to the way out', () => {
  show()
  const [keep, remove] = screen.getAllByRole('button')
  expect(keep.className).toBe('btn btn--secondary btn--compact')
  expect(remove.className).toBe('btn btn--danger-plain btn--compact')
  expect(document.activeElement).toBe(keep)
})

it('holds both buttons while it deletes', () => {
  show(true)
  for (const button of screen.getAllByRole('button'))
    expect(button).toHaveProperty('disabled', true)
})
