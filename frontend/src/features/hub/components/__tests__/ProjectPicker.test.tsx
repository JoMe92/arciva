import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import ProjectPicker from '../ProjectPicker'
import { listProjects, type ProjectApiResponse } from '../../../../shared/api/projects'

vi.mock('../../../../shared/api/projects', () => ({ listProjects: vi.fn() }))

const show = (names: string[]) => {
  vi.mocked(listProjects).mockResolvedValue(
    names.map((title) => ({ id: title, title, archived: false }) as ProjectApiResponse)
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectPicker onPick={vi.fn()} onCreate={vi.fn()} />
    </QueryClientProvider>
  )
}

it('offers a search as soon as there are many projects', async () => {
  show(Array.from({ length: 11 }, (_, index) => `Trip ${index + 1}`))
  fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'trip 11' } })
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'wedding' } })
  expect(screen.getByText('No projects found.')).toBeInTheDocument()
})

it('has no search for a few', async () => {
  show(['Alps', 'Coast'])
  expect(await screen.findByText('Alps')).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).toBeNull()
})
