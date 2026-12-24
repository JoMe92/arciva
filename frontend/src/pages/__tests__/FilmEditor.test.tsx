import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import NewCreationDialog from '../../features/creations/NewCreationDialog'
import * as api from '../../shared/api/creations'
import { triggerBrowserDownload } from '../../shared/downloads'
import CreationEditor from '../CreationEditor'

vi.mock('../../shared/api/creations', async (original) => ({
  ...(await original<typeof api>()),
  fetchCreation: vi.fn(),
  saveCreation: vi.fn(),
  createCreation: vi.fn(),
  exportCreation: vi.fn(),
}))
vi.mock('../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))
vi.mock('../../features/agent/Agent', () => ({ AgentButton: () => null }))
vi.mock('../../features/creations/usePictures', () => ({ usePictures: () => ({}) }))

const scene = (asset_id: string): api.CreationPage => ({
  background: '#000000',
  items: [
    {
      type: 'photo',
      asset_id,
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
      fill: false,
      focus_x: 0.5,
      focus_y: 0.5,
      zoom: 1,
    },
  ],
})
const FILM: api.Creation = {
  id: 'one',
  kind: 'film',
  title: 'Summer',
  project_id: null,
  revision: 1,
  created_at: '2026-12-24T12:00:00Z',
  updated_at: '2026-12-24T12:00:00Z',
  document: {
    version: 1,
    size: { width: 1920, height: 1080, unit: 'px' },
    pages: [scene('a'), { ...scene('b'), seconds: 2 }, scene('c')],
    film: { seconds: 4, transition: 'fade', motion: true },
  },
  photos: [],
  missing: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchCreation).mockResolvedValue(FILM)
  vi.mocked(api.saveCreation).mockImplementation(async (_, change) => ({ ...FILM, ...change }))
})
afterEach(() => vi.useRealTimers())

const show = (element: React.ReactNode, path = '/creations/one') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/creations/:id" element={<CreationEditor />} />
          <Route path="/new" element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )

it('starts a film with a scene for each photo', async () => {
  vi.mocked(api.createCreation).mockResolvedValue(FILM)
  const photos = [
    { id: 'a', ratio: 1.5 },
    { id: 'b', ratio: 0.7 },
  ]
  show(<NewCreationDialog photos={photos} projectId="p" title="Summer" onClose={vi.fn()} />, '/new')
  fireEvent.click(screen.getByRole('radio', { name: 'Film' }))
  fireEvent.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(api.createCreation).toHaveBeenCalled())
  const made = vi.mocked(api.createCreation).mock.calls[0][0]
  expect(made).toMatchObject({ kind: 'film', project_id: 'p' })
  expect(made.document).toMatchObject({
    size: { width: 3840, height: 2160 },
    film: { seconds: 4, transition: 'fade', motion: true },
  })
  // Nothing of a photo is cut off, and nothing is around it but black.
  expect(made.document.pages).toHaveLength(2)
  expect(made.document.pages[1]).toMatchObject({
    background: '#000000',
    items: [{ asset_id: 'b', fill: false, y: 0, height: 2160 }],
  })
})

it('changes how long the pages are shown', async () => {
  show(null)
  expect(await screen.findByText('0:10')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Seconds for each page'), { target: { value: '5' } })
  expect(screen.getByText('0:12')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('switch', { name: 'Another time for this page' }))
  fireEvent.change(screen.getByLabelText('Seconds for this page'), { target: { value: '8' } })
  expect(screen.getByText('0:15')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('switch', { name: 'Slow movement' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add text' }))
  await waitFor(() => expect(api.saveCreation).toHaveBeenCalled(), { timeout: 5000 })
  const { document } = vi.mocked(api.saveCreation).mock.calls.at(-1)![1]
  expect(document.film).toEqual({ seconds: 5, transition: 'fade', motion: false })
  // Dark letters could not be read on the black page.
  expect(document.pages[0].items[1]).toMatchObject({ type: 'text', color: '#ffffff' })
  expect(document.pages.map(({ seconds }) => seconds)).toEqual([8, 2, undefined])
})

it('plays the film', async () => {
  show(null)
  const play = await screen.findByRole('button', { name: 'Play' })
  vi.useFakeTimers()
  fireEvent.click(play)
  expect(screen.getByText('1 of 3 · 0:10')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(4000))
  expect(screen.getByText('2 of 3 · 0:10')).toBeInTheDocument()
  // This one is shorter.
  act(() => vi.advanceTimersByTime(2000))
  expect(screen.getByText('3 of 3 · 0:10')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(4000))
  const dialog = within(screen.getByRole('dialog', { name: 'Preview of the film' }))
  expect(dialog.getByRole('button', { name: 'Play' })).toBeInTheDocument()
})

it('exports one file and tells how far it is', async () => {
  let finish = () => {}
  vi.mocked(api.exportCreation).mockImplementation(async (_id, _body, options) => {
    options?.onProgress?.({ completed: 3, total: 3, percent: 62 })
    await new Promise<void>((resolve) => (finish = resolve))
    return { url: '/film', filename: 'Summer.mp4' }
  })
  show(null)
  fireEvent.click(await screen.findByRole('button', { name: 'Export' }))
  expect(screen.getByRole('radio', { name: 'Film (MP4)' })).toBeChecked()
  fireEvent.click(screen.getAllByRole('button', { name: 'Export' }).at(-1)!)
  expect(await screen.findByRole('button', { name: 'Making the film, 62 %' })).toBeDisabled()
  finish()
  await waitFor(() => expect(triggerBrowserDownload).toHaveBeenCalledWith('/film', 'Summer.mp4'))
  expect(vi.mocked(api.exportCreation).mock.calls[0][1]).toEqual({ format: 'MP4' })
})
