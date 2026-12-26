import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import SelectionBar from '../components/SelectionBar'

it('offers on a phone to put the selected photos into another project', () => {
  const onToProject = vi.fn()
  render(
    <SelectionBar
      rail={false}
      photoActions={{ selectedCount: 2, onToProject, onRemove: vi.fn() }}
      onEdit={vi.fn()}
      onExport={vi.fn()}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  const names = screen.getAllByRole('menuitem').map((item) => item.textContent)
  // Removing from the project has a button of its own.
  expect(names).toEqual(['Add 2 photos to project…', 'New project from 2 photos…', 'Move to trash'])
  fireEvent.click(screen.getByRole('menuitem', { name: 'New project from 2 photos…' }))
  expect(onToProject).toHaveBeenCalledWith(true)
})
