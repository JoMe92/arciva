import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Switch from '../Switch'
import { startMove } from '../../features/hub/importPhotos'
import {
  getCatalog,
  listCatalogs,
  matchPhotos,
  sendCatalog,
  type Catalog,
} from '../../shared/api/moves'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../features/hub/importPhotos', () => ({ startMove: vi.fn() }))
vi.mock('../../shared/api/moves', () => ({
  getCatalog: vi.fn(),
  listCatalogs: vi.fn(),
  matchPhotos: vi.fn(),
  sendCatalog: vi.fn(),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const catalog: Catalog = {
  id: 'c1',
  name: 'Photos.lrcat',
  app: 'lightroom',
  state: 'ready',
  problem: null,
  arrived: 0,
  created_at: '2026-12-01T10:00:00Z',
  summary: {
    photos: 1204,
    albums: 12,
    rated: 300,
    labelled: 0,
    flagged: 0,
    with_keywords: 0,
    edited: 80,
    copies: 0,
    folders: [{ path: '/Volumes/Photos', photos: 1204 }],
    left: { masks: 7 },
  },
}

function photo(path: string) {
  const file = new File(['x'], path.split('/').pop()!, {
    type: path.endsWith('.jpg') ? 'image/jpeg' : 'text/plain',
  })
  Object.defineProperty(file, 'webkitRelativePath', { value: path })
  return file
}
const choose = (label: string, files: File[]) =>
  fireEvent.change(screen.getByLabelText(label), { target: { files } })

describe('Switch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(listCatalogs).mockResolvedValue([])
    vi.mocked(sendCatalog).mockResolvedValue({ ...catalog, state: 'reading', summary: null })
    vi.mocked(getCatalog).mockResolvedValue(catalog)
    render(
      <ThemeProvider>
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          <MemoryRouter>
            <Switch />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>
    )
  })

  it('opens the dialog of the system in the desktop application', async () => {
    sessionStorage.setItem('arciva:window', 'key')
    vi.stubGlobal('fetch', async (url: string) => {
      const files = [{ name: '1.jpg', size: 9, modified: 1 }]
      const body = url.endsWith('/content') ? { files, folders: [] } : { id: 'x', name: '2026' }
      return new Response(JSON.stringify(body))
    })
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Lightroom Classic' }))
      const input = vi.spyOn(screen.getByLabelText('Folder with photos'), 'click')
      fireEvent.click(screen.getByRole('button', { name: 'Choose folder with photos' }))
      expect(await screen.findByText('1 photo found')).toBeInTheDocument()
      expect(input).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
      sessionStorage.clear()
    }
  })

  it('brings the photos of a catalog along', async () => {
    vi.mocked(matchPhotos).mockResolvedValue([
      { photo_id: 'p1', unclear: false, arrived: false },
      { photo_id: null, unclear: false, arrived: false },
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Lightroom Classic' }))
    choose('Catalog', [new File(['x'], 'Photos.lrcat')])
    expect(await screen.findByText('/Volumes/Photos (1,204)')).toBeInTheDocument()
    expect(screen.getByText('Masks and local adjustments: 7')).toBeInTheDocument()

    choose('Folder with photos', [photo('Photos/1.jpg'), photo('Photos/2.jpg')])
    fireEvent.click(await screen.findByRole('button', { name: /^Bring 2 photos/ }))
    expect(matchPhotos).toHaveBeenCalledWith('c1', ['Photos/1.jpg', 'Photos/2.jpg'])
    const [photos] = vi.mocked(startMove).mock.calls[0]
    expect(await photos[0].about()).toEqual({ app: 'lightroom', photo_id: 'p1' })
    expect(screen.getByText('2 photos are on the way')).toBeInTheDocument()
  })

  it('makes projects of folders without a catalog', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'darktable' }))
    choose('Folder with photos', [photo('Photos/Norway/1.jpg')])
    fireEvent.click(await screen.findByLabelText(/Make a project of each folder/))
    fireEvent.click(screen.getByRole('button', { name: /^Bring 1 photo/ }))
    const [photos] = vi.mocked(startMove).mock.calls[0]
    expect(await photos[0].about()).toEqual({ app: 'darktable', folder: undefined, sidecars: [] })
  })

  it('says why a catalog cannot be used', async () => {
    vi.mocked(getCatalog).mockResolvedValue({
      ...catalog,
      state: 'failed',
      problem: 'This is a ZIP file.',
      summary: null,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lightroom Classic' }))
    choose('Catalog', [new File(['x'], 'Photos.lrcat')])
    expect(await screen.findByRole('alert')).toHaveTextContent('This is a ZIP file.')
    // The photos can still come along without it.
    choose('Folder with photos', [photo('Photos/1.jpg')])
    expect(await screen.findByRole('button', { name: /^Bring 1 photo/ })).toBeEnabled()
  })

  it('says when a folder has no photos', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Another app' }))
    choose('Folder with photos', [photo('Photos/notes.txt')])
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('no photos'))
  })
})

describe('Welcome', () => {
  it('can be skipped and does not come back', () => {
    localStorage.clear()
    vi.mocked(listCatalogs).mockResolvedValue([])
    render(
      <ThemeProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={[{ pathname: '/switch', state: { welcome: true } }]}>
            <Routes>
              <Route path="/switch" element={<Switch />} />
              <Route path="/" element={<p>Start page</p>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>
    )
    expect(screen.getByRole('heading', { name: 'Welcome to Arciva' })).toBeInTheDocument()
    expect(localStorage.getItem('arciva-welcomed-test-user')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByText('Start page')).toBeInTheDocument()
  })
})
