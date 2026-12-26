import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { createProject, listProjects, type ProjectApiResponse } from '../../../shared/api/projects'
import { getImageHubSettings } from '../../../shared/api/settings'
import ToProjectDialog from '../components/ToProjectDialog'

vi.mock('../../../shared/api/projects', () => ({ listProjects: vi.fn(), createProject: vi.fn() }))
vi.mock('../../../shared/api/settings', () => ({ getImageHubSettings: vi.fn() }))

const project = (id: string, title: string, tags: string[] = []) =>
  ({ id, title, tags, asset_count: 0, preview_images: [] }) as unknown as ProjectApiResponse

const onSend = vi.fn()
const onOpenProject = vi.fn()
const onClose = vi.fn()

function open(create: boolean) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToProjectDialog
        count={3}
        sourceId="year"
        sourceName="2026"
        create={create}
        onSend={onSend}
        onOpenProject={onOpenProject}
        onClose={onClose}
      />
    </QueryClientProvider>
  )
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  onSend.mockResolvedValue({ added: 3, moved: false })
  vi.mocked(listProjects).mockResolvedValue([
    project('year', '2026', ['family']),
    project('trip', 'Norway'),
  ])
  vi.mocked(createProject).mockImplementation(async ({ title }) => project('new', title))
  vi.mocked(getImageHubSettings).mockResolvedValue({ metadata_inheritance: 'ask' })
})

it('creates a project with the photos and asks where to go on', async () => {
  open(true)
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: ' August ' } })
  fireEvent.click(screen.getByText('Description, client and tags'))
  // The tags of the other projects, once these are known.
  fireEvent.click(await screen.findByRole('button', { name: 'family' }))
  press('Create project')

  expect(await screen.findByRole('status')).toHaveTextContent('3 photos added to “August”.')
  expect(createProject).toHaveBeenCalledWith({
    title: 'August',
    note: undefined,
    client: undefined,
    tags: ['family'],
  })
  expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }), {
    keep: true,
    move: false,
  })
  expect(screen.getByText('Open “August” now, or stay in “2026”?')).toBeInTheDocument()

  press('Open project')
  expect(onOpenProject).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }))
  expect(onClose).not.toHaveBeenCalled()
})

it('asks for a name before it creates anything', async () => {
  open(true)
  press('Create project')
  expect(await screen.findByRole('alert')).toHaveTextContent('Project name is required.')
  expect(createProject).not.toHaveBeenCalled()
})

it('moves the photos to another project and stays', async () => {
  onSend.mockResolvedValue({ added: 2, moved: true })
  open(false)
  const norway = await screen.findByRole('button', { name: /Norway/ })
  // The photos are in this one already.
  expect(screen.getByRole('button', { name: /2026.*This project/ })).toBeDisabled()
  fireEvent.click(screen.getByLabelText('Keep ratings and edits'))
  fireEvent.click(screen.getByLabelText('Remove from “2026”'))
  fireEvent.click(norway)

  // The paragraph that said "Adding…" is another one now, so the text is what to wait for.
  expect(await screen.findByText('3 photos moved to “Norway”.')).toHaveRole('status')
  expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ id: 'trip' }), {
    keep: false,
    move: true,
  })
  press('Stay here')
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(onOpenProject).not.toHaveBeenCalled()
})

it('leads from the projects to a new one and back', async () => {
  open(false)
  fireEvent.click(await screen.findByRole('button', { name: 'New project…' }))
  expect(screen.getByLabelText('Project name')).toBeInTheDocument()
  press('Back')
  expect(await screen.findByRole('button', { name: /Norway/ })).toBeInTheDocument()
})

it('does not keep ratings and edits if the user never wants that', async () => {
  vi.mocked(getImageHubSettings).mockResolvedValue({ metadata_inheritance: 'never' })
  open(false)
  fireEvent.click(await screen.findByRole('button', { name: /Norway/ }))
  await waitFor(() =>
    expect(onSend).toHaveBeenCalledWith(expect.anything(), { keep: false, move: false })
  )
})

it('says that nothing was new', async () => {
  onSend.mockResolvedValue({ added: 0, moved: false })
  open(false)
  fireEvent.click(await screen.findByRole('button', { name: /Norway/ }))
  expect(await screen.findByText('“Norway” had the selection already.')).toBeInTheDocument()
})

it('keeps the name after an error and does not create the project twice', async () => {
  onSend.mockRejectedValueOnce(new Error('The server does not answer.'))
  open(true)
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'August' } })
  press('Create project')
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '“August” was created, but the photos could not be added. The server does not answer.'
  )
  expect(screen.getByLabelText('Project name')).toHaveValue('August')

  press('Create project')
  expect(await screen.findByRole('status')).toHaveTextContent('3 photos added to “August”.')
  expect(createProject).toHaveBeenCalledTimes(1)
})

it('says why a project could not be created', async () => {
  vi.mocked(createProject).mockRejectedValue(new Error('No connection.'))
  open(true)
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'August' } })
  press('Create project')
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The project could not be created. No connection.'
  )
  expect(onSend).not.toHaveBeenCalled()
})
