import { useRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { trapTab } from './trapTab'

function Dialog() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div ref={ref} onKeyDown={(event) => trapTab(event, ref.current)}>
      <button>First</button>
      <button>Last shown</button>
      <button
        ref={(node) => {
          if (node) node.checkVisibility = () => false
        }}
      >
        Hidden
      </button>
    </div>
  )
}

it('goes from the last shown element to the first and back', () => {
  render(<Dialog />)
  const first = screen.getByText('First')
  const last = screen.getByText('Last shown')
  last.focus()
  fireEvent.keyDown(last, { key: 'Tab' })
  expect(first).toHaveFocus()
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
  expect(last).toHaveFocus()
})
