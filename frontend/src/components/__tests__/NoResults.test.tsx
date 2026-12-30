import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import NoResults from '../NoResults'

describe('no matches in the current view (FB-20)', () => {
  it('updates the same status when the last photos arrive, without moving focus', () => {
    const search = vi.fn()
    const reset = vi.fn()
    const view = render(<NoResults incomplete onReset={reset} onSearchMeaning={search} />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('No matches so far')
    expect(status).toHaveTextContent('Not all photos are loaded yet.')
    expect(screen.queryByRole('button', { name: 'Search by meaning' })).toBeNull()
    const clear = screen.getByRole('button', { name: 'Clear filters' })
    clear.focus()
    view.rerender(<NoResults onReset={reset} onSearchMeaning={search} />)
    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('No photo has these words.')
    expect(status).not.toHaveTextContent('Clear filters')
    expect(clear).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Search by meaning' }))
    expect(search).toHaveBeenCalledOnce()
    expect(reset).not.toHaveBeenCalled()
  })

  it('names the filtered collection and clears only through the offered action', () => {
    const reset = vi.fn()
    render(<NoResults projects onReset={reset} />)
    expect(screen.getByRole('heading', { name: 'No matches' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('No projects match your current filters.')
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(reset).toHaveBeenCalledOnce()
  })
})
