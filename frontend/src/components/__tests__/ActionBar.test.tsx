import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ActionBar from '../ActionBar'

it('has rare actions in a menu, and deleting last', () => {
  const onSelect = vi.fn()
  const action = (key: string, more = {}) => ({ key, label: key, icon: null, onSelect, ...more })
  render(
    <ActionBar
      rail={false}
      disabled={false}
      actions={[action('Add'), action('Date', { more: true }), action('Trash', { danger: true })]}
    />
  )
  const names = screen.getAllByRole('button').map((button) => button.textContent)
  expect(names).toEqual(['Add', 'More', 'Trash'])
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Date' }))
  expect(onSelect).toHaveBeenCalledOnce()
})
