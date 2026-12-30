import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OverflowMenu } from '../OverflowMenu'

afterEach(() => vi.unstubAllGlobals())

const edit = { key: 'edit', label: 'Edit', onSelect: vi.fn() }
const pinned = { key: 'pin', label: 'Pin', checked: true, onSelect: vi.fn() }
const trash = { key: 'trash', label: 'Move to trash', onSelect: vi.fn() }

it.each([
  ['ArrowDown', 'Edit'],
  ['ArrowUp', 'Move to trash'],
])('opens with %s and names the menu it controls', (key, name) => {
  const behind = vi.fn()
  render(
    <div onKeyDown={behind}>
      <OverflowMenu label="Actions" items={[edit, pinned, trash]} />
    </div>
  )
  const button = screen.getByRole('button', { name: 'Actions', expanded: false })
  expect(button).not.toHaveAttribute('aria-controls')
  expect(fireEvent.keyDown(button, { key })).toBe(false)
  const menu = screen.getByRole('menu', { name: 'Actions' })
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(button).toHaveAttribute('aria-controls', menu.id)
  expect(screen.getByRole('menuitem', { name })).toHaveFocus()
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(behind).not.toHaveBeenCalled()
  expect(button).toHaveFocus()
  expect(button).not.toHaveAttribute('aria-controls')
  expect(screen.queryByRole('menu')).toBeNull()
})

it('omits empty tabs and keeps the menu associated when only one tab remains', () => {
  const hidden = { ...edit, disabled: true }
  const first = { value: 'edit', label: 'Editing', items: [hidden] }
  const second = { value: 'view', label: 'View', items: [pinned] }
  const third = { value: 'file', label: 'File', items: [trash] }
  const { rerender } = render(<OverflowMenu tabs={[first, second, third]} />)
  const trigger = screen.getByRole('button', { name: 'More actions' })
  fireEvent.click(trigger)
  expect(screen.queryByRole('tab', { name: 'Editing' })).toBeNull()
  expect(screen.getByRole('tab', { name: 'View', selected: true })).toBeVisible()
  expect(trigger).toHaveAttribute('aria-controls', screen.getByRole('menu').id)
  rerender(<OverflowMenu tabs={[first, third]} />)
  expect(screen.queryByRole('tab')).toBeNull()
  expect(screen.getByRole('menuitem', { name: trash.label })).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-controls', screen.getByRole('menu').id)
  rerender(<OverflowMenu tabs={[first]} />)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(trigger).toHaveFocus()
})

it('omits unavailable commands and switches, keeping one line between groups', () => {
  render(
    <OverflowMenu
      items={[
        { ...edit, disabled: true, separated: true },
        { key: 'share', label: 'Share', onSelect: vi.fn() },
        { ...pinned, disabled: true, separated: true },
        { key: 'copy', label: 'Copy', disabled: true, onSelect: vi.fn() },
        trash,
        { key: 'remove', label: 'Remove', disabled: true, separated: true, onSelect: vi.fn() },
      ]}
    />
  )
  fireEvent.click(screen.getByRole('button'))
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Share',
    'Move to trash',
  ])
  expect(screen.queryByRole('menuitemcheckbox')).toBeNull()
  expect(screen.getByRole('separator').nextElementSibling).toHaveTextContent('Move to trash')
})

it('keeps focus on a surviving choice, recovers it after removal and closes an empty menu', () => {
  const { rerender } = render(<OverflowMenu items={[edit, pinned]} />)
  const button = screen.getByRole('button')
  fireEvent.click(button)
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
  rerender(<OverflowMenu items={[edit, pinned, trash]} />)
  expect(screen.getByRole('menuitemcheckbox', { name: 'Pin', checked: true })).toHaveFocus()
  rerender(<OverflowMenu items={[edit, { ...pinned, disabled: true }]} />)
  expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
  rerender(<OverflowMenu items={[{ ...edit, disabled: true }]} />)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(button).toHaveFocus()
  expect(button).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(button)
  fireEvent.keyDown(button, { key: 'ArrowUp' })
  rerender(<OverflowMenu items={[edit]} />)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(button).not.toHaveAttribute('aria-disabled')
})

it.each([
  [390, true],
  [1440, false],
])('is a sheet at the bottom on a phone, and at its button elsewhere (%s px)', (width, sheet) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', 844)
  const onSelect = vi.fn()
  render(<OverflowMenu label="Actions" items={[{ key: 'a', label: 'Turn', onSelect }]} />)
  const button = screen.getByRole('button', { name: 'Actions' })
  fireEvent.click(button)
  const menu = screen.getByRole('menu', { name: 'Actions' })
  expect(menu.classList.contains('sheet-in')).toBe(sheet)
  expect(menu.style.width).toBe(sheet ? '' : '248px')

  // Beside it, a tap closes, and the focus is back where it was.
  fireEvent.click(menu.parentElement!)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(button).toHaveFocus()

  fireEvent.click(button)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Turn' }))
  expect(onSelect).toHaveBeenCalledOnce()
  expect(screen.queryByRole('menu')).toBeNull()
})
