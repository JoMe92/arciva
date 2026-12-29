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

it('never has more than five buttons', () => {
  const action = (key: string, more = {}) => ({
    key,
    label: key,
    icon: null,
    onSelect: vi.fn(),
    ...more,
  })
  const names = (count: number, rare: boolean, turn = false) => {
    const view = render(
      <ActionBar
        rail={false}
        disabled={false}
        menu={{ label: 'Turn', icon: null, items: turn ? [action('Left'), action('Right')] : [] }}
        actions={[
          ...['A', 'B', 'C', 'D', 'E'].slice(0, count).map((key) => action(key)),
          ...(rare ? [action('Date', { more: true })] : []),
          action('Trash', { danger: true }),
        ]}
      />
    )
    const found = screen.getAllByRole('button').map((button) => button.textContent)
    view.unmount()
    return found.join(' ')
  }
  expect(names(4, false)).toBe('A B C D Trash')
  expect(names(4, true)).toBe('A B C More Trash')
  expect(names(5, false)).toBe('A B C More Trash')
  expect(names(3, false, true)).toBe('A B C Turn Trash')
  expect(names(3, true, true)).toBe('A B Turn More Trash')
  expect(names(4, false, true)).toBe('A B Turn More Trash')
})
