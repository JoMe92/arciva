import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SegmentedChoice from '../SegmentedChoice'
import Tabs from '../Tabs'
import ViewSegments from '../ViewSegments'
import { isTyping, movesControl } from '../../shared/keyboard'

const OPTIONS = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
]
const show = () =>
  render(<SegmentedChoice name="n" label="Group" options={OPTIONS} value="a" onChange={vi.fn()} />)

it('marks a value and a view with the same segment, keeping panel tabs separate (FORM-5, FORM-6)', () => {
  const choice = { options: OPTIONS, value: 'a', onChange: vi.fn() }
  render(
    <>
      <SegmentedChoice {...choice} name="n" label="Value" />
      <ViewSegments {...choice} label="View" />
      <Tabs label="Parts" tabs={OPTIONS} value="a" panelId="panel" onChange={vi.fn()} />
    </>
  )

  expect(screen.getByRole('radiogroup', { name: 'Value' })).toHaveClass('segments')
  expect(screen.getByRole('group', { name: 'View' })).toHaveClass('segments')
  const radio = screen.getByRole('radio', { name: 'First', checked: true })
  const button = screen.getByRole('button', { name: 'First', pressed: true })
  const tab = screen.getByRole('tab', { name: 'First', selected: true })
  expect(radio.closest('label')).toHaveClass('segment')
  expect(button).toHaveClass('segment')
  expect(tab).toHaveClass('tab')
  expect(tab).not.toHaveClass('segment')
  expect(tab).toHaveAttribute('aria-controls', 'panel')
})

describe('a group of choices and the keys of the page', () => {
  it('gives the keys back after a click', async () => {
    show()
    const second = screen.getByRole('radio', { name: 'Second' })
    second.focus()
    fireEvent.click(screen.getByText('Second'), { detail: 1 })
    await waitFor(() => expect(second).not.toHaveFocus())
  })

  it('keeps the arrows for those who came with Tab, and leaves all other keys', () => {
    show()
    const first = screen.getByRole('radio', { name: 'First' })
    first.focus()
    fireEvent.click(first, { detail: 0 })
    expect(first).toHaveFocus()
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key })
      Object.defineProperty(event, 'target', { value: first })
      return event
    }
    expect(isTyping(first)).toBe(false)
    expect(movesControl(press('ArrowRight'))).toBe(true)
    expect(movesControl(press('5'))).toBe(false)
  })
})
