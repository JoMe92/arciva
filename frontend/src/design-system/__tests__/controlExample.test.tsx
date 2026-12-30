import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import ControlExample from '../ControlExample'

it('distinguishes pressed, expanded, checked and selected states (BTN-9, MENU-12, FORM-20)', () => {
  render(<ControlExample />)
  const preset = within(screen.getByRole('group', { name: 'Export preset' }))
  const pin = preset.getByRole('button', { name: 'Pin', pressed: false })
  fireEvent.click(pin)
  expect(preset.getByRole('button', { name: 'Pin', pressed: true })).toBe(pin)

  const menu = preset.getByRole('button', { name: 'Actions for Summer', expanded: false })
  fireEvent.click(menu)
  fireEvent.click(
    screen.getByRole('menuitemcheckbox', { name: 'Include location', checked: false })
  )
  expect(preset.getByRole('status')).toHaveTextContent('With location')
  expect(menu).toHaveFocus()
  fireEvent.click(menu)
  expect(
    screen.getByRole('menuitemcheckbox', { name: 'Include location', checked: true })
  ).toBeVisible()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rename…' }))
  expect(screen.queryByRole('menu')).toBeNull()
  const dialog = within(screen.getByRole('dialog', { name: 'Rename preset' }))
  const name = dialog.getByRole('textbox', { name: 'Preset name' })
  fireEvent.change(name, { target: { value: ' ' } })
  expect(dialog.getByRole('button', { name: 'Rename' })).toBeDisabled()
  expect(name).toHaveAccessibleDescription('Enter a name.')
  fireEvent.change(name, { target: { value: 'Autumn' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Rename' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(preset.getByRole('button', { name: 'Actions for Autumn', expanded: false })).toHaveFocus()
  expect(preset.getByRole('heading', { name: 'Autumn' })).toBeVisible()

  const details = preset.getByText('File settings')
  fireEvent.click(details)
  const format = preset.getByRole('combobox', { name: 'File format' })
  expect(within(format).getAllByRole('option')).toHaveLength(5)
  fireEvent.change(format, { target: { value: 'TIFF' } })
  fireEvent.click(details)
  expect(format).not.toBeVisible()
  expect(preset.getByRole('status')).toHaveTextContent('TIFF · With location · Pinned')
  fireEvent.click(details)
  expect(preset.getByRole('option', { selected: true })).toHaveTextContent('TIFF')
})
