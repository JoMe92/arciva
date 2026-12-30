import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import RecoveryExample from '../RecoveryExample'

const button = (name: string) => screen.getByRole('button', { name })
const situation = () => screen.getByRole('combobox', { name: 'Situation' })
const choose = (value: string) => fireEvent.change(situation(), { target: { value } })

describe('finding missing content in the gallery (BUILD-6)', () => {
  it('distinguishes an unfinished search and lets the reader repeat it', () => {
    render(<RecoveryExample />)
    expect(screen.getByRole('heading', { name: 'No matches' })).toBeVisible()
    choose('incomplete')
    expect(screen.getByRole('status')).toHaveTextContent('No matches so far')
    fireEvent.click(button('Finish loading'))
    expect(screen.getByRole('heading', { name: 'No matches' })).toBeVisible()
    expect(situation()).toHaveFocus()
    fireEvent.click(button('Clear filters'))
    expect(screen.getByRole('list', { name: 'Library' })).toBeVisible()
    expect(button('Restart example')).toHaveFocus()
    fireEvent.click(button('Restart example'))
    expect(situation()).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('No matches so far')
  })

  it('keeps hidden entries private when changing examples', () => {
    render(<RecoveryExample />)
    choose('hidden')
    const toggle = button('Show hidden')
    toggle.focus()
    fireEvent.click(toggle)
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Robin')).toBeVisible()
    choose('filtered')
    choose('hidden')
    expect(screen.queryByText('Robin')).toBeNull()
    expect(button('Show hidden')).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the request in progress until a reply arrives', () => {
    render(<RecoveryExample />)
    choose('failed')
    fireEvent.click(button('Try again'))
    expect(button('Trying again…')).toBeDisabled()
    expect(button('Simulate reply')).toHaveFocus()
    fireEvent.click(button('Simulate reply'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('list', { name: 'Library' })).toBeVisible()
  })

  it.each([
    ['empty', 'No photos yet', 'Add sample photos'],
    ['offline', 'No connection', 'Restore connection'],
  ])('offers the right next step for %s', (value, title, action) => {
    render(<RecoveryExample />)
    choose(value)
    expect(screen.getByRole('heading', { name: title })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    fireEvent.click(button(action))
    expect(screen.getByRole('status')).toHaveTextContent('2 photos')
  })
})
