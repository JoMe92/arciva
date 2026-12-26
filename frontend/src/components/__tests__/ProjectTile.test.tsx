import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ProjectTile from '../ProjectTile'
import type { Project } from '../../features/projects/types'

const project: Project = {
  id: 'p1',
  title: 'Alps',
  client: 'Unassigned',
  aspect: 'portrait',
  assetCount: 1,
}

it('opens the project, and a menu with three dots', () => {
  const onOpen = vi.fn()
  const onSelect = vi.fn()
  render(
    <ProjectTile
      project={project}
      onOpen={onOpen}
      menuItems={[{ key: 'settings', label: 'Project settings', onSelect }]}
    />
  )
  expect(screen.getByText('1 photo')).toBeInTheDocument()

  const dots = screen.getByRole('button', { name: 'Actions for Alps' })
  // Its border would touch the one of the tile.
  expect(dots).toHaveClass('icon-button', 'border-transparent')
  fireEvent.click(dots)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Project settings' }))
  expect(onSelect).toHaveBeenCalledOnce()
  expect(onOpen).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Open Alps' }))
  expect(onOpen).toHaveBeenCalledWith('p1')
})
