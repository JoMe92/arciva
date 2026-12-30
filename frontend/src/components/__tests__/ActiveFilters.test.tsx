import { createRef, useRef, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ActiveFilters from '../ActiveFilters'

function FilteredList() {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [values, setValues] = useState(['RAW', '3 stars', 'Portrait'])
  return (
    <>
      <button ref={triggerRef}>Filters</button>
      <ActiveFilters
        triggerRef={triggerRef}
        filters={values.map((label) => ({
          label,
          onRemove: () => setValues(values.filter((value) => value !== label)),
        }))}
        summary="4 of 23 photos"
        onClear={() => setValues([])}
      />
    </>
  )
}

describe('ActiveFilters', () => {
  it('shows nothing without filters', () => {
    const { container } = render(
      <ActiveFilters triggerRef={createRef()} filters={[]} summary="23 photos" onClear={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps focus on the next filter, then the previous one, then Filters (KEY-13)', () => {
    render(<FilteredList />)
    const remove = (label: string) =>
      screen.getByRole('button', { name: `Remove filter: ${label}` })
    expect(screen.getByRole('group', { name: 'Active filters' })).toHaveTextContent(
      '4 of 23 photos'
    )
    const middle = remove('3 stars')
    const last = remove('Portrait')
    // Scrolling into view before the row shrinks can put the focused filter off screen.
    let stillInRow: boolean | undefined
    last.addEventListener('focus', () => {
      stillInRow = middle.isConnected
    })
    middle.focus()
    fireEvent.click(middle)
    expect(last).toHaveFocus()
    expect(stillInRow).toBe(false)
    fireEvent.click(remove('Portrait'))
    expect(remove('RAW')).toHaveFocus()
    fireEvent.click(remove('RAW'))
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
  })

  it('returns to Filters when Clear all removes its own row', () => {
    render(<FilteredList />)
    const clear = screen.getByRole('button', { name: 'Clear all' })
    expect(clear).toHaveClass('btn', 'btn--plain', 'btn--compact', 'whitespace-nowrap')
    expect(clear).toHaveTextContent('Clear all')
    expect(clear).toHaveAttribute('title', 'Clear all')
    clear.focus()
    fireEvent.click(clear)
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
  })

  it.each([true, false])(
    'keeps focus when removing a gallery and its visitor (KEY-13, another filter: %s)',
    (more) => {
      function ScopedList() {
        const triggerRef = useRef<HTMLElement>(null)
        const [scope, setScope] = useState(['Gallery', 'Visitor'])
        const values = more ? [...scope, 'Open requests'] : scope
        return (
          <>
            <details>
              <summary ref={triggerRef}>Filters</summary>
            </details>
            {values.length ? (
              <ActiveFilters
                triggerRef={triggerRef}
                filters={values.map((label) => ({
                  label,
                  onRemove: () => setScope([]),
                }))}
                onClear={vi.fn()}
              />
            ) : null}
          </>
        )
      }
      render(<ScopedList />)
      fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Gallery' }))
      const target = more
        ? screen.getByRole('button', { name: 'Remove filter: Open requests' })
        : screen.getByText('Filters')
      expect(target).toHaveFocus()
    }
  )
})
