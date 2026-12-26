import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../shared/api/galleries'
import { ThemeProvider } from '../../shared/theme'
import GalleryPage from '../GalleryPage'

vi.mock('../../shared/api/galleries', async (original) => ({
  ...(await original<typeof api>()),
  fetchGallery: vi.fn(),
  changeGallery: vi.fn(),
  markGallerySeen: vi.fn(async () => undefined),
  removeFromGallery: vi.fn(async () => undefined),
  refreshGallery: vi.fn(async () => undefined),
  answerInGallery: vi.fn(async () => undefined),
  finishComment: vi.fn(async () => undefined),
  reopenForVisitor: vi.fn(async () => undefined),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const photo = (number: number, patch: Partial<api.GalleryPhoto> = {}): api.GalleryPhoto => ({
  number,
  asset_id: `asset-${number}`,
  version: 1,
  width: 600,
  height: 400,
  chosen_by: [],
  note: '',
  stars: [],
  ...patch,
})
const comment = (id: number, number: number | null, text: string): api.GalleryComment => ({
  id,
  number,
  text,
  shape: null,
  created_at: '2026-12-24T12:00:00Z',
  done: false,
  by_owner: false,
  name: 'Anna',
})
const gallery = (patch: Partial<api.GalleryDetail> = {}): api.GalleryDetail => ({
  id: 'one',
  title: 'Norway',
  downloads: false,
  expires_at: null,
  created_at: '2026-12-24T12:00:00Z',
  token: 'secret',
  total: 3,
  finished: 3,
  status: 'ready',
  error_message: null,
  has_password: false,
  views: 2,
  last_viewed_at: null,
  selection: true,
  selection_limit: null,
  selection_sent_at: '2026-12-24T12:00:00Z',
  selection_new: true,
  chosen: 1,
  on_host: true,
  link: 'https://my.fly.dev/g/secret',
  published: true,
  comments_allowed: true,
  project_id: 'project',
  photos: [photo(1, { chosen_by: ['Anna'], stars: [['Anna', 5]] }), photo(2), photo(4)],
  visitors: [
    { id: 7, name: 'Anna', sent_at: '2026-12-24T12:00:00Z', message: 'Thanks', chosen: 1 },
  ],
  comments: [comment(1, 2, 'Brighter, please'), comment(2, null, 'Very nice')],
  ...patch,
})

function show(patch: Partial<api.GalleryDetail> = {}) {
  vi.mocked(api.fetchGallery).mockResolvedValue(gallery(patch))
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/galleries/one']}>
          <Routes>
            <Route path="/galleries/:id" element={<GalleryPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
const section = (name: string) => within(screen.getByRole('region', { name }))
beforeEach(() => vi.clearAllMocks())

it('shows which photos are shared, and what visitors said', async () => {
  show()
  expect(
    await screen.findByRole('button', { name: 'Photo 1, selected by 1, 5 stars' })
  ).toBeInTheDocument()
  expect(screen.getByLabelText('Link')).toHaveValue('https://my.fly.dev/g/secret')
  const photos = section('Shared photos')
  expect(photos.getAllByRole('button', { name: /^Photo/ })).toHaveLength(3)
  fireEvent.click(photos.getByRole('button', { name: 'With comments 1' }))
  expect(photos.getAllByRole('button', { name: /^Photo/ })).toHaveLength(1)
  expect(section('About the whole gallery').getByText('Very nice')).toBeInTheDocument()
  // The same menu as in the list.
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Norway' }))
  expect(screen.getByRole('menuitem', { name: 'Change gallery…' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Delete gallery…' })).toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  await waitFor(() => expect(api.markGallerySeen).toHaveBeenCalledWith('one'))
  fireEvent.click(section('Visitors').getByRole('button', { name: 'Let them change it again' }))
  await waitFor(() => expect(api.reopenForVisitor).toHaveBeenCalledWith('one', 7))
})

it('answers, finishes comments, and removes a photo', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Photo 2, 1 comment' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Photo 2 of 3' }))
  expect(dialog.getByText('Brighter, please')).toBeInTheDocument()
  fireEvent.change(dialog.getByLabelText('Answer about this photo'), { target: { value: 'Sure' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Send comment' }))
  await waitFor(() => expect(api.answerInGallery).toHaveBeenCalledWith('one', 2, 'Sure'))
  fireEvent.click(dialog.getByRole('button', { name: 'Mark as done' }))
  await waitFor(() => expect(api.finishComment).toHaveBeenCalledWith('one', 1, true))
  await waitFor(() =>
    expect(dialog.getByRole('button', { name: 'Remove from the gallery' })).toBeEnabled()
  )
  fireEvent.click(dialog.getByRole('button', { name: 'Remove from the gallery' }))
  await waitFor(() => expect(api.removeFromGallery).toHaveBeenCalledWith('one', 2))
})

it('makes the copies again, and says when the link does not work', async () => {
  show({ expires_at: '2020-01-02T12:00:00Z', selection_new: false })
  fireEvent.click(await screen.findByRole('button', { name: 'Update photos' }))
  await waitFor(() => expect(api.refreshGallery).toHaveBeenCalledWith('one'))
  expect(screen.getByText(/The link does not work any more/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Link')).toBeNull()
  expect(api.markGallerySeen).not.toHaveBeenCalled()
})
