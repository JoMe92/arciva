import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { linkAssetsToProject } from '../../../shared/api/assets'
import { fetchImageHubAssets, type ImageHubAsset } from '../../../shared/api/hub'
import { ThemeProvider } from '../../../shared/theme'
import ImportFromLibrary from '../components/ImportFromLibrary'

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
vi.mock('../../../shared/api/hub', () => ({
  FIRST_LIBRARY_PHOTOS: 100,
  libraryStartPath: () => '/v1/image-hub/assets',
  fetchImageHubProjects: vi.fn(),
  fetchImageHubAssets: vi.fn(),
  fetchImageHubFacets: vi.fn(),
}))
vi.mock('../../../shared/api/assets', () => ({
  linkAssetsToProject: vi.fn(async () => ({ items: [] })),
}))
vi.mock('../../../shared/api/settings', () => ({
  getImageHubSettings: vi.fn(async () => ({ metadata_inheritance: 'ask' })),
}))

const photo = (id: string, projectId?: string): ImageHubAsset => ({
  asset_id: id,
  original_filename: `${id}.jpg`,
  type: 'JPEG',
  taken_at: '2024-05-01T10:00:00',
  projects: projectId ? [{ project_id: projectId, title: projectId, linked_at: '' }] : [],
})

const tile = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}.jpg`) })

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ImportFromLibrary
            projectId="current"
            onBack={vi.fn()}
            onClose={vi.fn()}
            onAdded={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchImageHubAssets).mockResolvedValue({
    assets: [photo('a'), photo('b', 'current'), photo('c'), photo('d')],
    total: 4,
    next_cursor: null,
  })
})

it('selects all photos that the project does not have, and none again', async () => {
  renderDialog()
  await tile('a')
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
  expect(await tile('b')).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByRole('button', { name: 'Select none' }))
  expect(screen.getByRole('button', { name: 'Add photos' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 3 photos' }))
  await waitFor(() =>
    expect(linkAssetsToProject).toHaveBeenCalledWith('current', {
      assetIds: ['a', 'c', 'd'],
      inheritLatest: false,
    })
  )
})

it('selects a range with shift and leaves out photos of the project', async () => {
  renderDialog()
  fireEvent.click(await tile('c'))
  fireEvent.click(await tile('a'), { shiftKey: true })
  expect(screen.getByRole('button', { name: 'Add 2 photos' })).toBeEnabled()
  expect(await tile('d')).toHaveAttribute('aria-pressed', 'false')
})

it('selects all photos with Ctrl + A, but not while typing', async () => {
  renderDialog()
  await tile('a')
  fireEvent.keyDown(screen.getByLabelText('Search photos'), { key: 'a', ctrlKey: true })
  expect(screen.getByRole('button', { name: 'Add photos' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'a', ctrlKey: true })
  expect(screen.getByRole('button', { name: 'Add 3 photos' })).toBeEnabled()
})

it('says that the rest is still loading, and does not select a part as if it were all', async () => {
  vi.mocked(fetchImageHubAssets).mockImplementation(({ cursor }) =>
    cursor
      ? new Promise(() => {})
      : Promise.resolve({ assets: [photo('a')], total: 2, next_cursor: 'more' })
  )
  renderDialog()
  await tile('a')
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
  expect(screen.getByText(/^1 of 2 photos are loaded/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Select none' })).not.toBeInTheDocument()
})
