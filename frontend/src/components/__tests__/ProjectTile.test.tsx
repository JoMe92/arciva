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

it('opens the project, and its settings from the menu only', () => {
  const onOpen = vi.fn()
  const onEdit = vi.fn()
  render(<ProjectTile project={project} onOpen={onOpen} onEdit={onEdit} />)
  expect(screen.getByText('1 photo')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Edit Alps' }))
  expect(onEdit).toHaveBeenCalledWith(project)
  expect(onOpen).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Open Alps' }))
  expect(onOpen).toHaveBeenCalledWith('p1')
})
