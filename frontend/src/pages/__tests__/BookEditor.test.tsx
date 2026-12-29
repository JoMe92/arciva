import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { bookPages, newBook } from '../../features/creations/document'
import NewCreationDialog from '../../features/creations/NewCreationDialog'
import * as api from '../../shared/api/creations'
import CreationEditor from '../CreationEditor'

vi.mock('../../shared/api/creations', async (original) => ({
  ...(await original<typeof api>()),
  fetchCreation: vi.fn(),
  saveCreation: vi.fn(),
  createCreation: vi.fn(),
  exportCreation: vi.fn(async () => ({ url: '/book', filename: 'Summer.pdf' })),
}))
vi.mock('../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))
vi.mock('../../features/agent/Agent', () => ({ AgentButton: () => null }))
vi.mock('../../features/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../../features/creations/usePictures', () => ({ usePictures: () => ({}) }))

const A4 = { width: 297, height: 210, unit: 'mm' as const }
const IDS = ['a', 'b', 'c', 'd', 'e']
const ratios = { a: 1.5, b: 0.7, c: 1.5, d: 1.5, e: 0.7 }
const BOOK: api.Creation = {
  id: 'one',
  kind: 'book',
  title: 'Summer',
  project_id: null,
  project_title: null,
  revision: 1,
  created_at: '2026-12-24T12:00:00Z',
  updated_at: '2026-12-24T12:00:00Z',
  document: newBook(IDS, A4, { perPage: 0, ratios, title: 'Summer' }),
  photos: [],
  missing: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchCreation).mockResolvedValue(BOOK)
  vi.mocked(api.saveCreation).mockImplementation(async (_, change) => ({ ...BOOK, ...change }))
})

const show = (element: React.ReactNode, path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: '/creations/:id', element: <CreationEditor /> },
            { path: '/new', element },
          ],
          { initialEntries: [path] }
        )}
      />
    </QueryClientProvider>
  )

const idsOf = ({ items }: api.CreationPage) =>
  items.flatMap((item) => (item.type === 'photo' ? item.asset_id : []))

it('puts all photos in a book, in their order', () => {
  expect(bookPages(5)).toEqual([1, 2, 2])
  expect(bookPages(5, 4)).toEqual([4, 1])
  const [cover, ...pages] = BOOK.document.pages
  expect(cover.items).toMatchObject([
    { asset_id: 'a', x: 0, y: 0, width: 297 },
    { type: 'text', text: 'Summer' },
  ])
  expect(pages.map(idsOf)).toEqual([['a'], ['b', 'c'], ['d', 'e']])
  // It has about the shape of the page.
  expect(pages[0].items[0]).toMatchObject({ x: 0, y: 0, width: 297, height: 210, fill: true })
  const [tall] = newBook(['b'], A4, { perPage: 0, ratios, title: 'x' }).pages.slice(1)
  expect(tall.items[0]).toMatchObject({ fill: false })
})

it('starts a book', async () => {
  vi.mocked(api.createCreation).mockResolvedValue(BOOK)
  const photos = IDS.map((id) => ({ id, ratio: 1.5 }))
  show(
    <NewCreationDialog photos={photos} projectId={null} title="Summer" onClose={vi.fn()} />,
    '/new'
  )
  fireEvent.click(screen.getByRole('radio', { name: 'Photo book' }))
  expect(screen.getByText('4 pages')).toBeInTheDocument()
  // Books are printed.
  expect(screen.queryByRole('option', { name: /Story/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(api.createCreation).toHaveBeenCalled())
  expect(vi.mocked(api.createCreation).mock.calls[0][0]).toMatchObject({
    kind: 'book',
    document: { size: A4 },
  })
})

it('shows all pages, and moves them', async () => {
  show(null, '/creations/one')
  fireEvent.click(await screen.findByTitle('All pages'))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getAllByRole('listitem')).toHaveLength(4)
  expect(dialog.getByRole('button', { name: 'Move Cover forward' })).toBeDisabled()
  fireEvent.click(dialog.getByRole('button', { name: 'Move Page 3 back' }))
  await waitFor(() => expect(api.saveCreation).toHaveBeenCalled(), { timeout: 5000 })
  const { document } = vi.mocked(api.saveCreation).mock.calls.at(-1)![1]
  expect(document.pages.map(idsOf)).toEqual([['a'], ['a'], ['d', 'e'], ['b', 'c']])
  fireEvent.click(dialog.getByRole('button', { name: 'Open Page 2' }))
  expect(screen.getByText('2 of 4')).toBeInTheDocument()
})

it('exports with more paper for the printer', async () => {
  show(null, '/creations/one')
  fireEvent.click(await screen.findByRole('button', { name: 'Export' }))
  fireEvent.click(screen.getByRole('radio', { name: '3 mm' }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Export' }).at(-1)!)
  await waitFor(() => expect(api.exportCreation).toHaveBeenCalled())
  expect(vi.mocked(api.exportCreation).mock.calls[0][1]).toEqual({ format: 'PDF', bleed: 3 })
})
