import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ActiveFilters from '../ActiveFilters'

describe('ActiveFilters', () => {
  it('shows nothing without filters', () => {
    const { container } = render(
      <ActiveFilters filters={[]} summary="23 photos" onClear={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('removes one filter or all, and keeps the focus', () => {
    const onRemove = vi.fn()
    const onClear = vi.fn()
    render(
      <ActiveFilters
        filters={[{ label: 'RAW', onRemove }]}
        summary="4 of 23 photos"
        onClear={onClear}
      />
    )
    expect(screen.getByRole('group', { name: 'Active filters' })).toHaveTextContent(
      '4 of 23 photos'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: RAW' }))
    expect(onRemove).toHaveBeenCalledOnce()
    expect(onClear).not.toHaveBeenCalled()
    const clear = screen.getByRole('button', { name: 'Clear all' })
    expect(clear).toHaveTextContent('Clear all')
    expect(clear).toHaveAttribute('title', 'Clear all')
    expect(clear).toHaveFocus()
    fireEvent.click(clear)
    expect(onClear).toHaveBeenCalledOnce()
  })
})
