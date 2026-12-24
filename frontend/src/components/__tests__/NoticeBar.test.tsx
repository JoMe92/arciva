import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import NoticeBar from '../NoticeBar'

const onClose = vi.fn()
const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))

beforeEach(() => {
  vi.useFakeTimers()
  onClose.mockReset()
})
afterEach(() => vi.useRealTimers())

it('leaves after six seconds, and later when it offers something', () => {
  const { rerender } = render(<NoticeBar notice={{ message: 'Done.' }} onClose={onClose} />)
  wait(6)
  expect(onClose).toHaveBeenCalledTimes(1)

  onClose.mockReset()
  rerender(<NoticeBar notice={{ message: 'Removed.' }} onUndo={vi.fn()} onClose={onClose} />)
  wait(11)
  expect(onClose).not.toHaveBeenCalled()
  wait(1)
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('waits while somebody is about to use its button', () => {
  render(<NoticeBar notice={{ message: 'Removed.' }} onUndo={vi.fn()} onClose={onClose} />)
  fireEvent.focus(screen.getByRole('button', { name: 'Undo' }))
  wait(60)
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.blur(screen.getByRole('button', { name: 'Undo' }))
  wait(12)
  expect(onClose).toHaveBeenCalled()
})

it('keeps a failure until it is closed', () => {
  render(<NoticeBar notice={{ message: 'Not saved.', failed: true }} onClose={onClose} />)
  wait(600)
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close message' }))
  expect(onClose).toHaveBeenCalled()
})
