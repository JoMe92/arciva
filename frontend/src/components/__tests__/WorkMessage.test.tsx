import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkFailed, WorkMessage } from '../WorkMessage'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the message of work that somebody waits for', () => {
  it('says what happens and counts the seconds, which are not announced', () => {
    render(
      <WorkMessage title="Removing the object…" since={Date.now()} onCancel={() => undefined} />
    )
    const message = screen.getByRole('group', { name: 'Removing the object…' })
    expect(message).not.toHaveTextContent(/\d/)
    act(() => vi.advanceTimersByTime(4100))
    expect(message).toHaveTextContent('Removing the object… 4 s')
    expect(message.closest('[role="status"], [aria-live]')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('has a bar with its number while a model is loaded', () => {
    render(<WorkMessage title="Finding…" since={null} loaded={0.42} onCancel={() => undefined} />)
    expect(screen.getByRole('progressbar', { name: 'Loading the model' })).toHaveValue(0.42)
    expect(screen.getByText('Loading the model, 42%')).toBeVisible()
  })

  it('can be cancelled', () => {
    const cancel = vi.fn()
    render(<WorkMessage title="Finding…" since={null} waiting={2} onCancel={cancel} />)
    expect(screen.getByText('2 more after this')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(cancel).toHaveBeenCalledOnce()
  })
})

it('offers to try again only if that can help (FB-7)', () => {
  const [retry, close] = [vi.fn(), vi.fn()]
  const { rerender } = render(<WorkFailed message="No." onRetry={retry} onClose={close} />)
  expect(screen.getByRole('alert')).toHaveTextContent('No.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close message' }))
  expect([retry, close].map(({ mock }) => mock.calls.length)).toEqual([1, 1])
  rerender(<WorkFailed message="No." onClose={close} />)
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
})
