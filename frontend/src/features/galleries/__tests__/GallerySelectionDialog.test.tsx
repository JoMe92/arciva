import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { linkAssetsToProject, updateAssetInteractions } from '../../../shared/api/assets'
import * as api from '../../../shared/api/galleries'
import { createProject } from '../../../shared/api/projects'
import { GallerySelectionDialog } from '../GallerySelectionDialog'

vi.mock('../../../shared/api/galleries', async (original) => ({
  ...(await original<object>()),
  fetchSelection: vi.fn(),
  reopenSelection: vi.fn(async () => undefined),
}))
vi.mock('../../../shared/api/assets', async (original) => ({
  ...(await original<object>()),
  linkAssetsToProject: vi.fn(async () => ({ items: [] })),
  updateAssetInteractions: vi.fn(async () => ({ items: [] })),
}))
vi.mock('../../../shared/api/projects', async (original) => ({
  ...(await original<object>()),
  createProject: vi.fn(async ({ title }: { title: string }) => ({ id: 'new', title })),
}))

const photo = (number: number, chosen: boolean, note = '') => ({
  asset_id: `asset-${number}`,
  number,
  chosen,
  note,
})
const show = (selection: Partial<api.GallerySelection> = {}) => {
  vi.mocked(api.fetchSelection).mockResolvedValue({
    project_id: 'project',
    sent_at: '2026-12-24T12:00:00Z',
    message: 'Thanks',
    photos: [photo(1, true), photo(2, false, 'Brighter'), photo(5, true)],
    ...selection,
  })
  const gallery = { id: 'one', title: 'Norway', selection_limit: 3 } as api.Gallery
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GallerySelectionDialog gallery={gallery} onClose={vi.fn()} />
    </QueryClientProvider>
  )
}
beforeEach(() => vi.clearAllMocks())

it('takes the chosen photos over, and only them', async () => {
  show()
  expect(await screen.findByText(/2 photos selected of 3 expected/)).toBeInTheDocument()
  expect(screen.getByText('Brighter')).toBeInTheDocument()
  const assetIds = ['asset-1', 'asset-5']
  fireEvent.click(screen.getByRole('button', { name: 'Mark as picks in the project' }))
  expect(await screen.findByText(/marked as picks/)).toBeInTheDocument()
  expect(updateAssetInteractions).toHaveBeenCalledExactlyOnceWith('project', {
    assetIds,
    picked: true,
  })
  fireEvent.click(screen.getByRole('button', { name: 'Make a new project' }))
  expect(await screen.findByText(/“Norway: selection” has the selected photos/)).toBeInTheDocument()
  expect(createProject).toHaveBeenCalledWith({ title: 'Norway: selection' })
  expect(linkAssetsToProject).toHaveBeenCalledWith('new', { assetIds, inheritLatest: true })
})

it('opens a selection again that was sent', async () => {
  show({ project_id: null })
  fireEvent.click(await screen.findByRole('button', { name: 'Let visitors change it again' }))
  await waitFor(() => expect(api.reopenSelection).toHaveBeenCalledWith('one'))
  expect(screen.queryByRole('button', { name: /Mark as picks/ })).toBeNull()
})
