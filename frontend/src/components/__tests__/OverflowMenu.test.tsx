import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OverflowMenu } from '../OverflowMenu'

afterEach(() => vi.unstubAllGlobals())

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
