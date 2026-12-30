import React from 'react'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import Library from '../Library'
import ImageHubBrowser from '../../features/hub/ImageHubBrowser'
import ImportStatus from '../../features/hub/components/ImportStatus'
import {
  fetchCompactPhotos,
  fetchLibraryWindow,
  fetchImageHubAssets,
  fetchImageHubFacets,
  fetchImageHubFolders,
  fetchImageHubProjects,
  fetchLibraryChanges,
  findTurns,
  libraryStartPath,
  turnLibraryPhotos,
} from '../../shared/api/hub'
import { NEWER_ANSWER } from '../../shared/api/early'
import { fetchFeatures } from '../../shared/api/features'
import { fetchAlbums } from '../../shared/api/smartAlbums'
import { linkAssetsToProject } from '../../shared/api/assets'
import { createProject, listProjects } from '../../shared/api/projects'
import { getImageHubSettings } from '../../shared/api/settings'
import { moveToTrash, removeFromProject, restoreFromTrash } from '../../shared/api/trash'
import type { ImageHubAsset } from '../../shared/api/hub'
import german from '../../locales/de'
import { setTexts, t } from '../../shared/i18n'
import { ThemeProvider } from '../../shared/theme'
import { LibraryUpdates } from '../../features/hub/libraryUpdates'
import { expectChanges } from '../../shared/hooks/useChanges'

vi.mock('../../shared/api/hub', () => ({
  FIRST_LIBRARY_PHOTOS: 100,
  libraryStartPath: () => '/v1/image-hub/assets',
  fetchImageHubProjects: vi.fn(),
  fetchCompactPhotos: vi.fn(),
  fetchLibraryWindow: vi.fn(),
  fetchImageHubAssets: vi.fn(),
  fetchImageHubFacets: vi.fn(),
  fetchLibraryChanges: vi.fn(),
  fetchImageHubFolders: vi.fn(),
  findTurns: vi.fn(),
  turnLibraryPhotos: vi.fn(),
}))

vi.mock('../../shared/api/features', () => ({ fetchFeatures: vi.fn() }))
vi.mock('../../shared/api/smartAlbums', () => ({
  fetchAlbums: vi.fn(),
  saveAlbum: vi.fn(),
  deleteAlbum: vi.fn(),
}))
vi.mock('../../shared/api/uploads', () => ({
  beginUploads: vi.fn(async () => [{ upload: { assetId: 'new', uploadToken: 'token' } }]),
  initDirectUpload: vi.fn(async () => ({ assetId: 'new', uploadToken: 'token' })),
  putUpload: vi.fn(),
  completeUpload: vi.fn(),
}))
vi.mock('../../shared/api/processing', async (original) => ({
  ...(await original<object>()),
  fetchProcessingState: vi.fn(async () => ({ running: true, waiting: 0, originals: 'connected' })),
}))
vi.mock('../../shared/api/trash', () => ({
  moveToTrash: vi.fn(),
  removeFromProject: vi.fn(),
  restoreFromTrash: vi.fn(),
}))
vi.mock('../../shared/api/assets', () => ({
  linkAssetsToProject: vi.fn(async () => ({ items: [] })),
}))
vi.mock('../../shared/api/projects', () => ({ listProjects: vi.fn(), createProject: vi.fn() }))
vi.mock('../../shared/api/settings', () => ({
  getImageHubSettings: vi.fn(async () => ({ metadata_inheritance: 'ask' })),
}))

const drawnTile = vi.hoisted(() => vi.fn())
vi.mock('../../features/hub/components/AssetTile', async (original) => {
  const { default: Tile } =
    await original<typeof import('../../features/hub/components/AssetTile')>()
  return {
    default: (props: React.ComponentProps<typeof Tile>) => {
      drawnTile(props.tile.id)
      return <Tile {...props} />
    },
  }
})
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const fetchAssets = vi.mocked(fetchImageHubAssets)

const photo = (id: string, projects: string[] = []): ImageHubAsset => ({
  asset_id: id,
  original_filename: `${id}.jpg`,
  type: 'JPEG',
  taken_at: '2024-05-01T10:00:00',
  thumb_url: `/thumb/${id}.jpg`,
  preview_url: `/preview/${id}.jpg`,
  projects: projects.map((title) => ({ project_id: title, title, linked_at: '' })),
})

function renderLibrary(
  page = <Library />,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/library']}>
          <Routes>
            <Route path="/library" element={page} />
            <Route
              path="/projects/:id"
              element={
                <p>
                  Workspace <Link to="/library">Library</Link>
                </p>
              }
            />
          </Routes>
          <ImportStatus />
          <LibraryUpdates />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

const NO_CHANGES = {
  until: 'now',
  complete: true,
  processing: 0,
  developing: 0,
  ids: [],
  import_state: { running: true, waiting: 0, uploading: 0, originals: 'connected' as const },
  ai: null,
}

const tile = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}.jpg`) })

describe('Library', () => {
  beforeEach(() => {
    window.innerWidth = 1440
    vi.clearAllMocks()
    vi.mocked(moveToTrash).mockImplementation(async (ids) => ({ changed: ids.length }))
    vi.mocked(restoreFromTrash).mockImplementation(async (ids) => ({ changed: ids.length }))
    vi.mocked(fetchFeatures).mockResolvedValue(['photo-source', 'library-order'])
    vi.mocked(fetchAlbums).mockResolvedValue([])
    vi.mocked(fetchLibraryChanges).mockReset().mockResolvedValue(NO_CHANGES)
    vi.mocked(fetchImageHubProjects).mockResolvedValue({
      projects: [
        { project_id: 'p1', name: 'Alps', asset_count: 5 },
        { project_id: 'p2', name: 'Baltic', asset_count: 3 },
      ],
    })
    fetchAssets.mockResolvedValue({
      assets: [photo('one', ['Alps', 'Baltic']), photo('two')],
      total: 240,
      next_cursor: null,
      buckets: [{ key: '2024', year: 2024, label: '2024', asset_count: 2 }],
    })
  })

  it('opens with the photos of all projects and the total count', async () => {
    renderLibrary()
    expect(await tile('one')).toBeInTheDocument()
    expect(await tile('two')).toBeInTheDocument()
    expect(screen.getByText('240 photos')).toBeInTheDocument()
    expect(fetchAssets).toHaveBeenCalledWith(expect.objectContaining({ mode: 'all' }))
  })

  it('draws no photo again while somebody types, and only the one that is chosen', async () => {
    renderLibrary()
    fireEvent.click(await tile('one'), { ctrlKey: true })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument())
    drawnTile.mockClear()
    fireEvent.click(await tile('two'))
    expect(new Set(drawnTile.mock.calls.flat()).size).toBe(1)
    drawnTile.mockClear()
    fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: 'a' } })
    expect(drawnTile).not.toHaveBeenCalled()
  })

  it('replaces the photos that the phone has kept as soon as there are newer ones', async () => {
    renderLibrary()
    await tile('one')
    fetchAssets.mockResolvedValue({ assets: [photo('three')], total: 1, next_cursor: null })
    act(() => {
      window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: libraryStartPath() }))
    })
    expect(await tile('three')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^one.jpg/ })).toBeNull()
  })

  it('loads a very long list without details, and those only for photos on the screen', async () => {
    const id = '00000000-0000-4000-8000-000000000001'
    const packed = (data: ArrayBufferView) =>
      btoa(String.fromCharCode(...new Uint8Array(data.buffer)))
    fetchAssets.mockImplementation(async ({ filters }) =>
      filters?.ids
        ? { assets: filters.ids.map((asset_id) => ({ ...photo('late'), asset_id })), total: 1 }
        : { assets: [photo('one')], total: 300_000, next_cursor: '1' }
    )
    vi.mocked(fetchCompactPhotos).mockResolvedValue({
      total: 300_000,
      count: 1,
      ids: packed(
        new Uint8Array(
          id
            .replace(/-/g, '')
            .match(/../g)!
            .map((x) => parseInt(x, 16))
        )
      ),
      times: packed(new Float64Array([Date.UTC(2020, 0, 5)])),
      kinds: packed(new Uint8Array([0])),
      paired: '',
      pairs: '',
      members: '',
    })
    renderLibrary()
    expect(await tile('one')).toBeInTheDocument()
    expect(await tile('late')).toBeInTheDocument()
    expect(fetchCompactPhotos).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'all', cursor: '1' }),
      expect.any(AbortSignal)
    )
    // The first photos, and those of the long list that are shown.
    expect(fetchAssets).toHaveBeenCalledTimes(2)
  })

  it.each([390, 1440])(
    'jumps to the last row without downloading the list at %i px',
    async (width) => {
      window.innerWidth = width
      const view = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600)
      const size = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width)
      const total = 300_000
      const assets = (start: number, count: number) =>
        Array.from({ length: Math.min(count, total - start) }, (_, n) =>
          photo('item' + (start + n))
        )
      fetchAssets.mockResolvedValue({
        total,
        assets: assets(0, 100),
        next_cursor: '100',
        window_revision: 'first',
      })
      vi.mocked(fetchLibraryWindow).mockImplementation(async (revision, target, overview) => {
        const start = Number(target)
        return {
          revision,
          start,
          total,
          assets: assets(start, 128),
          stride: 512,
          dates: overview ? ['2025-01-01', '2020-01-01'] : null,
        }
      })
      try {
        renderLibrary()
        const first = await tile('item0')
        const grid = first.closest('.overflow-y-auto') as HTMLElement
        fireEvent.keyDown(first, { key: 'End' })
        fireEvent.scroll(grid)
        const last = await tile('item299999')
        expect(last).toHaveFocus()
        expect(fetchCompactPhotos).not.toHaveBeenCalled()
        const jumps = vi.mocked(fetchLibraryWindow).mock.calls.map((call) => Number(call[1]))
        expect(jumps.some((at) => at > total - 256)).toBe(true)
        expect(jumps.every((at) => at === 100 || at > total - 512)).toBe(true)
        fireEvent.click(last)
        expect(await screen.findByText(/300,000 of 300,000/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
        expect(await screen.findByText(/299,999 of 300,000/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Next photo' }))
        expect(await screen.findByText(/300,000 of 300,000/)).toBeInTheDocument()
        expect(fetchCompactPhotos).not.toHaveBeenCalled()
      } finally {
        size.mockRestore()
        view.mockRestore()
      }
    }
  )

  it('follows the open photo by ID across a new order', async () => {
    fetchAssets.mockResolvedValue({
      total: 7000,
      assets: [photo('first')],
      next_cursor: '1',
      window_revision: 'before',
    })
    vi.mocked(fetchLibraryWindow).mockImplementation(async (revision) => {
      const moved = revision === 'after'
      return {
        revision,
        start: moved ? 2 : 1,
        total: moved ? 7001 : 7000,
        position: moved ? 2 : undefined,
        assets: Array.from({ length: 128 }, (_, i) => photo('older' + i)),
        stride: 512,
        dates: ['2025-01-01'],
      }
    })
    renderLibrary()
    fireEvent.click(await tile('older0'))
    expect(await screen.findByText(/2 of 7,000/)).toBeInTheDocument()
    fetchAssets.mockResolvedValue({
      total: 7001,
      assets: [photo('new'), photo('first')],
      next_cursor: '2',
      window_revision: 'after',
    })
    act(() => {
      window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: libraryStartPath() }))
    })
    expect(await screen.findByText(/3 of 7,001/)).toBeInTheDocument()
    expect(fetchLibraryWindow).toHaveBeenCalledWith(
      'after',
      'older0',
      true,
      expect.any(AbortSignal)
    )
    expect(fetchCompactPhotos).not.toHaveBeenCalled()
  })

  it('selects a loaded range across a page boundary without downloading the list', async () => {
    fetchAssets.mockResolvedValue({
      total: 7000,
      assets: [photo('first')],
      next_cursor: '1',
      window_revision: 'current',
    })
    vi.mocked(fetchLibraryWindow).mockResolvedValue({
      revision: 'current',
      start: 1,
      total: 7000,
      assets: [photo('second'), photo('third')],
      stride: 512,
      dates: ['2025-01-01'],
    })
    renderLibrary()
    fireEvent.click(await tile('first'), { ctrlKey: true })
    fireEvent.click(await tile('third'), { shiftKey: true })
    expect(await screen.findByText('3 selected')).toBeInTheDocument()
    expect(fetchCompactPhotos).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Delete' })
    await waitFor(() => expect(moveToTrash).toHaveBeenCalledWith(['first', 'second', 'third']))
  })

  it('waits for the whole selection before opening the photo menu after a refresh', async () => {
    renderLibrary()
    fireEvent.click(await tile('one'), { ctrlKey: true })
    fireEvent.click(await tile('two'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fetchAssets.mockResolvedValue({
      total: 7000,
      assets: [photo('one')],
      next_cursor: '1',
      window_revision: 'after',
    })
    let finish!: () => void
    vi.mocked(fetchLibraryWindow).mockImplementationOnce(
      (revision) =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              revision,
              start: 1,
              position: 1,
              total: 7000,
              assets: [photo('two')],
              stride: 512,
              dates: ['2025-01-01'],
            })
        })
    )
    act(() => {
      window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: libraryStartPath() }))
    })
    await waitFor(() =>
      expect(fetchLibraryWindow).toHaveBeenCalledWith('after', 'two', true, expect.any(AbortSignal))
    )
    const first = await tile('one')
    expect(first).toHaveAttribute('aria-pressed', 'true')
    fireEvent.contextMenu(first, { button: 2 })
    expect(screen.queryByRole('menu')).toBeNull()

    finish()
    expect(await screen.findByText('2 selected')).toBeInTheDocument()
    fireEvent.contextMenu(await tile('one'), { button: 2 })
    expect(screen.getByRole('menu')).toHaveTextContent('2 photos')
  })

  it('cancels the full list when a smaller selection replaces Select all', async () => {
    fetchAssets.mockResolvedValue({
      total: 7000,
      assets: [photo('first')],
      next_cursor: '1',
      window_revision: 'current',
    })
    vi.mocked(fetchLibraryWindow).mockResolvedValue({
      revision: 'current',
      start: 1,
      total: 7000,
      assets: [photo('second')],
      stride: 512,
      dates: ['2025-01-01'],
    })
    vi.mocked(fetchCompactPhotos).mockImplementationOnce(() => new Promise(() => {}))
    renderLibrary()
    const second = await tile('second')
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(fetchCompactPhotos).toHaveBeenCalledOnce()
    const signal = vi.mocked(fetchCompactPhotos).mock.calls[0][1]
    fireEvent.click(second, { ctrlKey: true })
    expect(signal?.aborted).toBe(true)
    fireEvent.keyDown(document.body, { key: 'Delete' })
    await waitFor(() => expect(moveToTrash).toHaveBeenCalledWith(['second']))
  })

  it('resolves every position on Select all and stops on a stale revision', async () => {
    const total = 5200
    const bytes = new Uint8Array(total * 16)
    const packed = (data: Uint8Array) => {
      let text = ''
      for (const byte of data) text += String.fromCharCode(byte)
      return btoa(text)
    }
    const asset = (n: number) => ({
      ...photo('item' + n),
      asset_id: '00000000-0000-0000-0000-' + n.toString(16).padStart(12, '0'),
    })
    for (let i = 0; i < total; i++) new DataView(bytes.buffer).setUint32(i * 16 + 12, i)
    fetchAssets.mockResolvedValue({
      total,
      assets: [asset(0)],
      next_cursor: '1',
      window_revision: 'revision',
    })
    vi.mocked(fetchLibraryWindow).mockResolvedValue({
      revision: 'revision',
      start: 1,
      total,
      assets: [asset(1)],
      stride: 512,
      dates: ['2024-01-01'],
    })
    vi.mocked(fetchCompactPhotos)
      .mockRejectedValueOnce({ status: 409 })
      .mockResolvedValue({
        total,
        count: total,
        ids: packed(bytes),
        times: packed(new Uint8Array(total * 8)),
        kinds: packed(new Uint8Array(total)),
        paired: '',
        pairs: '',
        members: '',
      })
    renderLibrary()
    await tile('item1')
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(await screen.findByText(/Could not verify the selection/)).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(moveToTrash).not.toHaveBeenCalled()
    await tile('item1')
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(await screen.findByText('5,200 selected')).toBeInTheDocument()
    expect(fetchCompactPhotos).toHaveBeenLastCalledWith(
      { mode: 'all', revision: 'revision' },
      expect.any(AbortSignal)
    )
    fireEvent.keyDown(document.body, { key: 'Delete' })
    await waitFor(() => expect(moveToTrash).toHaveBeenCalled())
    const selected = vi.mocked(moveToTrash).mock.calls[0][0]
    expect(selected).toHaveLength(total)
    expect(selected.at(-1)).toBe(asset(total - 1).asset_id)
  })

  it('says how many photos an action can change', async () => {
    const assets = Array.from({ length: 20_001 }, (_, number) => photo(`many${number}`))
    fetchAssets.mockResolvedValue({ assets, total: assets.length, next_cursor: null })
    renderLibrary()
    await tile('many0')
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(await screen.findByText(`${(20_001).toLocaleString()} selected`)).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(await screen.findByText(/^Select at most/)).toBeInTheDocument()
    expect(moveToTrash).not.toHaveBeenCalled()
  })

  it.each([390, 1440])('SCREEN-3 names the library in the header at %i px', async (width) => {
    window.innerWidth = width
    renderLibrary()
    const header = within(screen.getByRole('banner'))
    const button = header.getByRole('button', { name: 'Import photos into the library' })
    const click = vi.spyOn(screen.getByLabelText('Photos to import'), 'click')
    fireEvent.click(button)
    expect(click).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog', { name: 'Import photos into the library' })
    expect(within(dialog).getByText('A whole folder')).toBeInTheDocument()
    expect(within(dialog).queryByText('From the library')).toBeNull()
  })

  it('SCREEN-3 opens the gallery directly on a touch device, also in an empty library', async () => {
    window.innerWidth = 390
    fetchAssets.mockResolvedValue({ assets: [], total: 0, next_cursor: null, buckets: [] })
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    try {
      renderLibrary()
      await screen.findByRole('heading', { name: 'No photos yet' })
      const click = vi.spyOn(screen.getByLabelText('Photos to import'), 'click')
      const buttons = screen.getAllByRole('button', { name: 'Import photos into the library' })
      expect(buttons).toHaveLength(2)
      for (const button of buttons) fireEvent.click(button)
      expect(click).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('offers the import instead of a search while there are no photos', async () => {
    fetchAssets.mockResolvedValue({ assets: [], total: 0, next_cursor: null, buckets: [] })
    renderLibrary()
    expect(await screen.findByRole('heading', { name: 'No photos yet' })).toBeInTheDocument()
    const button = within(screen.getByRole('main')).getByRole('button', {
      name: 'Import photos into the library',
    })
    const click = vi.spyOn(screen.getByLabelText('Photos to import'), 'click')
    fireEvent.click(button)
    expect(click).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /A whole folder/ })).toBeInTheDocument()
    expect(screen.queryByText('From the library')).toBeNull()
  })

  it('shows the folders and the photos of one of them', async () => {
    vi.mocked(fetchImageHubFolders).mockResolvedValue([
      { path: '2026', asset_count: 9, exported: false },
      { path: '2026/05', asset_count: 9, exported: false },
      { path: '2026/05/Export', asset_count: 2, exported: true },
      { path: '2026/06', asset_count: 4, exported: false },
    ])
    fetchAssets.mockResolvedValue({
      assets: [
        { ...photo('one'), exported: true },
        { ...photo('two'), type: 'VIDEO' },
      ],
      total: 2,
      buckets: [],
    })
    renderLibrary()
    fireEvent.click(await screen.findByRole('button', { name: 'Folders' }))
    // The year is open, as there is no other. Its months are not.
    const may = await screen.findByRole('button', { name: 'Folders in 05' })
    expect(screen.queryByRole('button', { name: /^Export/ })).toBeNull()
    fireEvent.click(may)
    fireEvent.click(await screen.findByRole('button', { name: /^Export/ }))
    await waitFor(() =>
      expect(fetchAssets).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'folder', folder: '2026/05/Export' })
      )
    )
    expect(await screen.findByRole('button', { name: /^one.jpg.*, export/ })).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: /^two.jpg.*, video/ }))
    const video = await screen.findByLabelText('two.jpg', { selector: 'video' })
    expect(video).toHaveAttribute('src', expect.stringContaining('/v1/assets/two/video'))
    expect(screen.queryByRole('button', { name: 'Turn left' })).toBeNull()
    fireEvent.error(video)
    expect(screen.getByRole('link', { name: 'Download the video' })).toBeInTheDocument()
  })

  it('says when there are no photos among the chosen files', async () => {
    renderLibrary()
    const file = new File(['x'], 'notes.txt', { type: 'text/plain' })
    fireEvent.change(screen.getByLabelText('Photos to import'), { target: { files: [file] } })
    expect(
      await screen.findByText('There are no photos or videos in what you chose.')
    ).toBeInTheDocument()
  })

  it('narrows down to a project', async () => {
    renderLibrary()
    fireEvent.click(await screen.findByRole('button', { name: 'Projects' }))
    fireEvent.click(await screen.findByRole('button', { name: /Baltic/ }))
    await waitFor(() =>
      expect(fetchAssets).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'project', projectId: 'p2' })
      )
    )
  })

  it.each([
    [1440, 900],
    [360, 640],
    [844, 390],
  ])('opens Filters above the grid at %i × %i (D62)', async (width, height) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    try {
      renderLibrary()
      const photo = await tile('one')
      const filters = screen.getByRole('button', { name: 'Filters' })
      if (width < 1024) expect(screen.queryByRole('slider', { name: 'Thumbnail size' })).toBeNull()
      filters.focus()
      fireEvent.click(filters)
      const dialog = screen.getByRole('dialog', { name: 'Filters' })
      expect(dialog).toHaveFocus()
      expect(dialog).toHaveClass(width < 1024 ? 'sheet-in' : 'absolute')
      expect(filters).toHaveAttribute('aria-expanded', 'true')
      fireEvent.keyDown(dialog, { key: '/' })
      expect(dialog).toHaveFocus()
      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(filters).toHaveFocus()
      expect(photo).toBeInTheDocument()
      fireEvent.keyDown(filters, { key: '/' })
      expect(screen.getByRole('searchbox', { name: 'Search photos' })).toHaveFocus()
      fireEvent.click(filters)
      const show = within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Show 240 photos',
      })
      expect(Boolean(show.closest('header'))).toBe(height < 500)
      fireEvent.click(show)
      expect(filters).toHaveAttribute('aria-expanded', 'false')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps filters inside the photo picker without a second dialog (D62)', async () => {
    renderLibrary(
      <div role="dialog" aria-label="Choose photos">
        <ImageHubBrowser mode="select" />
      </div>
    )
    const picker = within(screen.getByRole('dialog', { name: 'Choose photos' }))
    const filters = await picker.findByRole('button', { name: 'Filters' })
    fireEvent.click(filters)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(picker.getByLabelText('Rating')).toBeInTheDocument()
    fireEvent.click(filters)
    expect(picker.queryByLabelText('Rating')).toBeNull()
  })

  it('resizes just the desktop grid without asking for the photos again (D62)', async () => {
    const width = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1000)
    try {
      renderLibrary()
      const photo = await tile('one')
      const grid = photo.closest('.grid')
      expect(grid).toHaveStyle({ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' })
      const requests = fetchAssets.mock.calls.length
      const size = screen.getByRole('slider', { name: 'Thumbnail size' })
      fireEvent.change(size, { target: { value: '50' } })
      expect(size).toHaveAttribute('aria-valuetext', '300 px')
      expect(grid).toHaveStyle({ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' })
      expect(fetchAssets).toHaveBeenCalledTimes(requests)
      fireEvent.click(screen.getByRole('button', { name: 'List' }))
      expect(screen.queryByRole('slider', { name: 'Thumbnail size' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Grid' }))
      expect(screen.getByRole('slider', { name: 'Thumbnail size' })).toHaveAttribute(
        'aria-valuetext',
        '300 px'
      )
    } finally {
      width.mockRestore()
    }
  })

  it('sorts all photos, and has one place for the date', async () => {
    renderLibrary()
    await tile('one')
    fireEvent.change(await screen.findByRole('combobox', { name: 'Sort' }), {
      target: { value: 'name' },
    })
    await waitFor(() =>
      expect(fetchAssets).toHaveBeenLastCalledWith(
        expect.objectContaining({ mode: 'all', sort: 'name' })
      )
    )
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    expect(screen.getByLabelText('From')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close Filters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dates' }))
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close Filters' }))
    // The photos of a project begin with those that were added last.
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'added' } })
    await waitFor(() =>
      expect(fetchAssets.mock.lastCall![0]).toMatchObject({ mode: 'project', projectId: 'p1' })
    )
    expect(fetchAssets.mock.lastCall![0]).not.toHaveProperty('sort')
  })

  it('offers no order that an older server would ignore', async () => {
    vi.mocked(fetchFeatures).mockResolvedValue(['photo-source'])
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    // The answer about the features is there.
    expect(await screen.findByLabelText('Phone photos')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Sort' })).toBeNull()
  })

  it.each([1440, 360])('waits for albums beside cached photos at %i px', async (width) => {
    window.innerWidth = width
    const client = new QueryClient()
    client.setQueryData(['imagehub-assets', { mode: 'all' }, undefined, 'windows'], {
      pages: [{ assets: [photo('one')], total: 1, next_cursor: null }],
      pageParams: [null],
    })
    vi.mocked(fetchAlbums).mockResolvedValue([
      { id: 'a1', name: 'Best RAW', filters: { types: ['RAW'] } },
    ])
    onlineManager.setOnline(false)
    try {
      renderLibrary(undefined, client)
      expect(await tile('one')).toBeEnabled()
      if (width === 360) {
        expect(screen.queryByText('No connection')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
      }
      expect(fetchAlbums).not.toHaveBeenCalled()
      expect(screen.queryByText('No connection')).toBeInTheDocument()
      expect(screen.getByText(/Your albums will load automatically/)).toBeVisible()

      act(() => onlineManager.setOnline(true))
      const album = await screen.findByRole('button', { name: 'Best RAW' })
      expect(screen.queryByText('No connection')).not.toBeInTheDocument()
      act(() => onlineManager.setOnline(false))
      expect(screen.queryByText('No connection')).not.toBeInTheDocument()
      fireEvent.click(album)
      expect(album).toHaveAttribute('aria-pressed', 'true')
    } finally {
      act(() => onlineManager.setOnline(true))
    }
  })

  it('lets the user retry a failed album list without reloading the photos', async () => {
    vi.mocked(fetchAlbums).mockRejectedValueOnce(new Error('unavailable'))
    renderLibrary()
    expect(await tile('one')).toBeEnabled()
    const message = await screen.findByText('Your albums could not be loaded.')
    const requests = fetchAssets.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(message).not.toBeInTheDocument())
    expect(fetchAlbums).toHaveBeenCalledTimes(2)
    expect(fetchAssets).toHaveBeenCalledTimes(requests)
  })

  it.each([
    ['desktop', 1280, 800, true],
    ['phone', 360, 640, false],
  ])('has the albums above the photos on a %s', async (_, width, height, always) => {
    const { innerWidth, innerHeight } = window
    Object.assign(window, { innerWidth: width, innerHeight: height })
    vi.mocked(fetchAlbums).mockResolvedValue([
      { id: 'a1', name: 'Best RAW', filters: { types: ['RAW'] } },
    ])
    try {
      renderLibrary()
      await tile('one')
      await waitFor(() => expect(fetchAlbums).toHaveBeenCalled())
      // Long enough for the answer to be on the page.
      await screen.findByRole('combobox', { name: 'Sort' })
      const album = () => screen.queryByRole('button', { name: 'Best RAW' })
      expect(Boolean(album())).toBe(always)
      if (always) return
      fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Best RAW' }))
      fireEvent.click(screen.getByRole('button', { name: 'Close Filters' }))
      // The open one can be closed again without the filters.
      expect(album()).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(album()!)
      await waitFor(() => expect(album()).toBeNull())
    } finally {
      Object.assign(window, { innerWidth, innerHeight })
    }
  })

  it('shows photos of a whole year', async () => {
    renderLibrary()
    fireEvent.click(await screen.findByRole('button', { name: 'Dates' }))
    fireEvent.click(await screen.findByText('2024'))
    await waitFor(() =>
      expect(fetchAssets).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'date', year: 2024, limit: 100 })
      )
    )
    expect(await tile('one')).toBeInTheDocument()
  })

  it('names in the handle what the chosen date leaves open', async () => {
    // A list of twenty screens, so that it has a handle.
    const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(10000)
    const view = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(500)
    const taken = (id: string, at: string) => ({ ...photo(id), taken_at: at })
    fetchAssets.mockImplementation(async ({ year, month, day, cursor }) => {
      // Older photos never arrive: what is chosen has to be enough.
      if (cursor) return new Promise(() => {})
      const bucket = { key: `${year}-${month}-${day}`, year: 2026, label: '', asset_count: 9 }
      return {
        assets: [taken('one', '2026-08-18T10:00:00'), taken('two', '2026-08-18T09:00:00')],
        total: 9000,
        // The year is loaded completely. That all its photos are of one day changes nothing:
        // "10:00" below the title "2026" would say too little.
        next_cursor: year && !month ? null : 'older',
        buckets: [
          month ? { ...bucket, month: 8, day: 18 } : year ? { ...bucket, month: 8 } : bucket,
        ],
      }
    })
    renderLibrary()
    const handle = () => screen.findByRole('slider', { name: 'Go to date' })
    await tile('one')
    expect(await handle()).toHaveTextContent(/^August 2026$/)

    fireEvent.click(screen.getByRole('button', { name: 'Dates' }))
    expect(await handle()).toHaveTextContent(/^August 2026$/)
    const tree = screen.getByRole('complementary')
    fireEvent.click(await within(tree).findByText('2026'))
    await waitFor(async () => expect(await handle()).toHaveTextContent(/^August$/))
    expect(await handle()).toHaveAttribute('aria-valuetext', 'August 2026')

    fireEvent.click(await within(tree).findByText('August'))
    await waitFor(async () => expect(await handle()).toHaveTextContent(/^(Tue 18|18 Tue)$/))
    expect((await handle()).getAttribute('aria-valuetext')).toMatch(/18.*2026/)

    fireEvent.click(await within(tree).findByText('18'))
    await waitFor(async () => expect(await handle()).toHaveTextContent(/^10:00/))
    expect((await handle()).getAttribute('aria-valuetext')).toMatch(/August.*2026, 10:00/)
    height.mockRestore()
    view.mockRestore()
  })

  it('names the time in the handle when all photos of a list are of one day', async () => {
    const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(10000)
    const view = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(500)
    const taken = (id: string, at: string) => ({ ...photo(id), taken_at: at })
    const first = [taken('one', '2026-08-18T10:00:00'), taken('two', '2026-08-18T09:00:00')]
    let older: (page: Awaited<ReturnType<typeof fetchImageHubAssets>>) => void = () => {}
    fetchAssets.mockImplementation(({ cursor }) =>
      cursor
        ? new Promise((resolve) => (older = resolve))
        : Promise.resolve({ assets: first, total: 3, next_cursor: 'older', buckets: [] })
    )
    renderLibrary()
    const handle = () => screen.findByRole('slider', { name: 'Go to date' })
    await tile('one')
    // The oldest photo is not there yet, and may be of another year.
    expect(await handle()).toHaveTextContent(/^August 2026$/)
    await waitFor(() => expect(fetchAssets).toHaveBeenCalledTimes(2))
    await act(async () =>
      older({ assets: [taken('three', '2026-08-18T07:00:00')], total: 3, next_cursor: null })
    )
    await waitFor(async () => expect(await handle()).toHaveTextContent(/^10:00/))
    height.mockRestore()
    view.mockRestore()
  })

  it('keeps the photos and stops asking when older ones cannot be loaded', async () => {
    const page = { assets: [photo('one')], total: 2, next_cursor: 'next', buckets: [] }
    let broken = true
    fetchAssets.mockImplementation(async ({ cursor }) => {
      if (!cursor) return page
      if (broken) throw new Error('offline')
      return { ...page, assets: [photo('two')], next_cursor: null }
    })
    renderLibrary()
    expect(await screen.findByText('Older photos could not be loaded.')).toBeInTheDocument()
    expect(await tile('one')).toBeInTheDocument()
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(fetchAssets).toHaveBeenCalledTimes(2)

    broken = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await tile('two')).toBeInTheDocument()
    expect(screen.queryByText('Older photos could not be loaded.')).toBeNull()
  })

  it('filters by camera, without a choice of lenses if there are none', async () => {
    vi.mocked(fetchImageHubFacets).mockResolvedValue({
      cameras: [{ name: 'Canon EOS R5', asset_count: 2 }],
      lenses: [],
      things: [],
    })
    renderLibrary()
    fireEvent.click(await screen.findByRole('button', { name: 'Filters' }))
    fireEvent.change(await screen.findByLabelText('Camera'), { target: { value: 'Canon EOS R5' } })
    await waitFor(() =>
      expect(fetchAssets).toHaveBeenCalledWith(
        expect.objectContaining({ filters: { cameras: ['Canon EOS R5'] } })
      )
    )
    expect(screen.queryByLabelText('Lens')).toBeNull()
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument()
  })

  it('names the filters while their panel is closed, and removes them', async () => {
    renderLibrary()
    await tile('one')
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.click(screen.getByRole('button', { name: 'RAW' }))
    fireEvent.change(screen.getByLabelText('Rating'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close Filters' }))
    fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: 'alps' } })
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )

    const bar = await screen.findByRole('group', { name: 'Active filters' })
    expect(bar).toHaveTextContent('“alps”')
    // In the row that is there anyway, beside the number, so that no photo moves (D188).
    await waitFor(() => expect(bar.parentElement).toHaveTextContent('240 photos'))
    expect(screen.queryByRole('heading', { name: 'All photos' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: RAW' }))
    await waitFor(() =>
      expect(fetchAssets).toHaveBeenLastCalledWith(
        expect.objectContaining({ filters: { ratings: [3], search: 'alps' } })
      )
    )
    expect(screen.getByRole('button', { name: 'Remove filter: 3 stars and up' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
    expect(screen.getByLabelText('Search photos')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
  })

  it('returns to Filters after clearing a search with no matches', async () => {
    fetchAssets.mockImplementation(async ({ filters }) =>
      filters?.search ? { assets: [], total: 0 } : { assets: [photo('one')], total: 1 }
    )
    renderLibrary()
    await tile('one')
    const search = screen.getByLabelText('Search photos')
    search.focus()
    fireEvent.change(search, { target: { value: 'absent' } })
    const reset = await screen.findByRole('button', { name: 'Clear filters' })
    expect(search).toHaveFocus()
    reset.focus()
    fireEvent.click(reset)
    await tile('one')
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
  })

  it('keeps "Select" in its place, disabled, while a search loads', async () => {
    renderLibrary()
    await tile('one')
    expect(screen.getByRole('button', { name: 'Select' })).toBeEnabled()
    fetchAssets.mockReturnValue(new Promise(() => {}))
    fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: 'zoo' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Select' })).toBeDisabled())
  })

  it('adds selected photos to a project and offers to open it', async () => {
    const project = (title: string) => ({ id: title, title, preview_images: [] }) as never
    vi.mocked(listProjects).mockResolvedValue([project('Alps'), project('Coast')])
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(await tile('one'))
    const open = screen.getByRole('button', { name: 'Add to project' })
    open.focus()
    fireEvent.click(open)

    const dialog = await screen.findByRole('dialog', { name: 'Add to project' })
    expect(dialog).toHaveFocus()
    expect(await screen.findByRole('button', { name: /Alps.*Already added/ })).toBeDisabled()
    // Tab goes round inside the dialog.
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(screen.getByLabelText('Keep ratings and edits from other projects')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(screen.getByRole('button', { name: 'Close Add to project' })).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(open).toHaveFocus()

    fireEvent.click(open)
    const calls = fetchAssets.mock.calls.length
    fireEvent.click(await screen.findByRole('button', { name: 'Coast' }))
    expect(await screen.findByText('1 photo added to Coast.')).toBeInTheDocument()
    expect(linkAssetsToProject).toHaveBeenCalledWith('Coast', {
      assetIds: ['one'],
      inheritLatest: true,
    })
    expect(fetchAssets).toHaveBeenCalledTimes(calls)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(removeFromProject).toHaveBeenCalledWith('Coast', ['one']))
    expect(await screen.findByText('The photos are no longer in Coast.')).toBeInTheDocument()

    // The selection ended when the photo was added.
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(await tile('one'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to project' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Coast' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    expect(await screen.findByText('Workspace')).toBeInTheDocument()
  })

  it('shows a new pair at once, also while its photo is open', async () => {
    vi.mocked(listProjects).mockResolvedValue([
      { id: 'Coast', title: 'Coast', preview_images: [] } as never,
    ])
    vi.mocked(linkAssetsToProject).mockResolvedValueOnce({
      items: [{ id: 'one', pair_id: 'x' }],
    } as never)
    renderLibrary()
    fireEvent.click(await tile('one'))
    fetchAssets.mockResolvedValue({
      assets: ['one', 'two'].map((id) => ({ ...photo(id), is_paired: true, pair_id: 'x' })),
      total: 2,
      next_cursor: null,
      buckets: [],
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Add to project' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Coast' }))
    expect(await screen.findByText('1 of 1')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'one.jpg' })).toBeInTheDocument()
  })

  it('waits for the setting before it takes over edits', async () => {
    let answer = (_: { metadata_inheritance: 'never' }) => {}
    vi.mocked(getImageHubSettings).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    vi.mocked(listProjects).mockResolvedValue([
      { id: 'Coast', title: 'Coast', preview_images: [] } as never,
    ])
    renderLibrary()
    fireEvent.click(await tile('one'))
    fireEvent.click(await screen.findByRole('button', { name: 'Add to project' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Coast' }))
    expect(linkAssetsToProject).not.toHaveBeenCalled()
    answer({ metadata_inheritance: 'never' })
    await waitFor(() =>
      expect(linkAssetsToProject).toHaveBeenCalledWith('Coast', {
        assetIds: ['one'],
        inheritLatest: false,
      })
    )
  })

  it('creates a project once, even if adding the open photo fails at first', async () => {
    vi.mocked(listProjects).mockResolvedValue([])
    vi.mocked(createProject).mockResolvedValue({ id: 'new', title: 'New' } as never)
    vi.mocked(linkAssetsToProject).mockRejectedValueOnce(new Error('offline'))
    renderLibrary()
    fireEvent.click(await tile('two'))
    fireEvent.click(await screen.findByRole('button', { name: 'Add to project' }))
    for (const result of [/Could not add the photos. offline/, '1 photo added to New.']) {
      fireEvent.change(await screen.findByLabelText('Name of a new project'), {
        target: { value: 'New' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Create' }))
      expect(await screen.findByText(result)).toBeInTheDocument()
    }
    expect(createProject).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('link', { name: 'New' })).toHaveAttribute(
      'href',
      '/projects/new'
    )
  })

  it('opens a photo, steps on and closes it by going back', async () => {
    renderLibrary()
    fireEvent.click(await tile('one'))
    const viewer = await screen.findByRole('dialog', { name: 'one.jpg' })
    expect(screen.getByRole('link', { name: 'Alps' })).toHaveAttribute('href', '/projects/Alps')
    expect(screen.getByRole('link', { name: 'Baltic' })).toBeInTheDocument()

    fireEvent.keyDown(viewer, { key: 'ArrowRight' })
    expect(await screen.findByRole('dialog', { name: 'two.jpg' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Alps' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Add to project' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back to the library' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await tile('one')).toBeInTheDocument()
  })

  it('leads from a photo to its project', async () => {
    renderLibrary()
    fireEvent.click(await tile('one'))
    fireEvent.click(await screen.findByRole('link', { name: 'Alps' }))
    expect(await screen.findByText(/Workspace/)).toBeInTheDocument()
  })

  it('shows only the photo until F is pressed again', async () => {
    renderLibrary()
    fireEvent.click(await tile('one'))
    const viewer = await screen.findByRole('dialog')
    const header = screen.getByRole('button', { name: 'Back to the library' }).parentElement
    expect(screen.getByRole('button', { name: 'Turn left' })).toBeInTheDocument()
    fireEvent.keyDown(viewer, { key: 'f' })
    expect(header).toHaveClass('hidden')
    expect(screen.queryByRole('button', { name: 'Turn left' })).toBeNull()
    fireEvent.keyDown(viewer, { key: 'f' })
    expect(header).not.toHaveClass('hidden')
    expect(screen.getByRole('button', { name: 'Turn left' })).toBeInTheDocument()
  })

  it('shows an imported photo as soon as the server has processed it', async () => {
    renderLibrary()
    await tile('one')
    await waitFor(() => expect(fetchLibraryChanges).toHaveBeenCalledTimes(1))
    expect(fetchAssets).toHaveBeenCalledTimes(1)

    const fresh = { ...photo('new'), taken_at: '2024-05-02T10:00:00' }
    fetchAssets.mockResolvedValue({ assets: [fresh], total: 1, next_cursor: null, buckets: [] })
    vi.mocked(fetchLibraryChanges).mockResolvedValueOnce({ ...NO_CHANGES, ids: ['new'] })
    const file = new File(['x'], 'new.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Photos to import'), { target: { files: [file] } })

    expect(await screen.findByRole('button', { name: /^new.jpg/ })).toBeInTheDocument()
    expect(await tile('one')).toBeInTheDocument()
    expect(screen.getByText('241 photos')).toBeInTheDocument()
    // Only the new photo was loaded, not the whole library.
    expect(fetchAssets).toHaveBeenCalledTimes(2)
    expect(fetchAssets).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: { ids: ['new'] } })
    )
  })

  it('shows an import that was processed while another page was open', async () => {
    renderLibrary()
    fireEvent.click(await tile('one'))
    fireEvent.click(await screen.findByRole('link', { name: 'Alps' }))
    await screen.findByText(/Workspace/)
    const before = fetchAssets.mock.calls.length

    vi.mocked(fetchLibraryChanges).mockClear()
    vi.mocked(fetchLibraryChanges).mockResolvedValueOnce({ ...NO_CHANGES, ids: ['new'] })
    act(() => expectChanges())
    await waitFor(() => expect(fetchLibraryChanges).toHaveBeenCalled())
    expect(fetchAssets).toHaveBeenCalledTimes(before)
    fireEvent.click(screen.getByRole('link', { name: 'Library' }))
    await waitFor(() => expect(fetchAssets).toHaveBeenCalledTimes(before + 1))
  })

  it('does not offer to restore a photo which this action did not trash', async () => {
    vi.mocked(moveToTrash).mockResolvedValueOnce({ changed: 0 })
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(await tile('two'))
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The list changed.')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('moves selected photos to the trash and brings them back', async () => {
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(await tile('two'))
    expect(screen.queryByRole('dialog')).toBeNull()
    fetchAssets.mockResolvedValue({ assets: [photo('one')], total: 239, buckets: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))

    await waitFor(() => expect(moveToTrash).toHaveBeenCalledWith(['two']))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^two.jpg/ })).toBeNull())
    const undo = await screen.findByRole('button', { name: 'Undo' })
    expect(undo.closest('[role="status"]')).toHaveTextContent('1 photo moved to the trash.')
    fireEvent.click(undo)
    await waitFor(() => expect(restoreFromTrash).toHaveBeenCalledWith(['two']))
  })

  it('offers Turn directly in the phone selection bar', async () => {
    window.innerWidth = 360
    const assets = [photo('one'), { ...photo('two'), ai_rating: 4 }]
    fetchAssets.mockResolvedValue({ assets, total: assets.length })
    vi.mocked(turnLibraryPhotos).mockImplementation(async (ids) =>
      ids.map((id) => ({ asset_id: id, thumb_url: `/thumb/${id}.jpg` }))
    )
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    const bar = within(screen.getByRole('group', { name: 'Selected photos' }))
    const labels = () => bar.getAllByRole('button').map((button) => button.textContent)
    const expected = ['Add', 'Export', 'Turn', 'More', 'Trash']
    for (const button of bar.getAllByRole('button')) expect(button).toBeDisabled()
    fireEvent.click(await tile('one'))
    expect(labels()).toEqual(expected)
    fireEvent.click(await tile('two'))
    expect(labels()).toEqual(expected)
    const more = bar.getByRole('button', { name: 'More actions' })
    fireEvent.click(more)
    expect(screen.getByRole('menuitem', { name: 'Use AI ratings' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Share gallery…' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /^Turn/ })).toBeNull()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    const turn = bar.getByRole('button', { name: 'Turn' })
    fireEvent.click(turn)
    const menu = within(screen.getByRole('menu', { name: 'Turn' }))
    expect(menu.getByRole('menuitem', { name: 'Turn left' })).toHaveFocus()
    expect(menu.getByRole('menuitem', { name: 'Turn right' })).toBeInTheDocument()
    expect(menu.getByRole('menuitem', { name: 'Turn upright' })).toBeInTheDocument()
    fireEvent.click(menu.getByRole('menuitem', { name: 'Turn left' }))
    expect(turn).toHaveFocus()
    expect(await screen.findByText('2 photos turned.')).toBeInTheDocument()
    expect(turnLibraryPhotos).toHaveBeenCalledExactlyOnceWith(['one', 'two'], 3)
    expect(screen.getByText('2 selected', { selector: '[aria-live="polite"]' })).toBeInTheDocument()
  })

  it('offers Drehen on a phone on its side and checks the selection for upright photos', async () => {
    const { innerHeight } = window
    window.innerWidth = 844
    window.innerHeight = 390
    vi.mocked(findTurns).mockResolvedValueOnce([])
    try {
      setTexts(german.texts, german.fromServer)
      renderLibrary()
      await tile('one')
      fireEvent.click(screen.getByRole('button', { name: t('Select') }))
      fireEvent.click(await tile('two'))
      const bar = within(screen.getByRole('group', { name: 'Ausgewählte Fotos' }))
      const turn = bar.getByRole('button', { name: 'Drehen' })
      expect(turn).toHaveTextContent('Drehen')
      fireEvent.click(turn)
      fireEvent.click(screen.getByRole('menuitem', { name: 'Aufrecht drehen' }))
      expect(await screen.findByText('Kein Foto muss gedreht werden.')).toBeInTheDocument()
      expect(findTurns).toHaveBeenCalledExactlyOnceWith(['two'])
      expect(turnLibraryPhotos).not.toHaveBeenCalled()
    } finally {
      setTexts({})
      window.innerHeight = innerHeight
    }
  })

  it('omits Turn for a video or a photo only on the phone', async () => {
    window.innerWidth = 390
    const video: ImageHubAsset = { ...photo('video'), type: 'VIDEO' }
    const assets = [video, { ...photo('local'), on_phone: true }]
    fetchAssets.mockResolvedValue({ assets, total: assets.length })
    renderLibrary()
    await tile('video')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    const bar = within(screen.getByRole('group', { name: 'Selected photos' }))
    fireEvent.click(await tile('video'))
    expect(bar.queryByRole('button', { name: 'Turn' })).toBeNull()
    fireEvent.click(await tile('local'))
    expect(bar.queryByRole('button', { name: 'Turn' })).toBeNull()
  })

  it('turns all photos, keeps them selected and turns them back', async () => {
    vi.mocked(turnLibraryPhotos).mockImplementation(async (ids, quarters) =>
      ids.map((id) => ({ asset_id: id, thumb_url: `/thumb/${id}.r${quarters}.jpg` }))
    )
    renderLibrary()
    await tile('one')
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    const calls = fetchAssets.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'More actions for the selected photos' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Turn right' }))
    expect(await screen.findByText('2 photos turned.')).toBeInTheDocument()
    expect(turnLibraryPhotos).toHaveBeenCalledWith(['one', 'two'], 1)
    expect((await tile('one')).querySelector('img')!.src).toContain('/thumb/one.r1.jpg')
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('2 photos turned back.')).toBeInTheDocument()
    expect(turnLibraryPhotos).toHaveBeenLastCalledWith(['one', 'two'], 3)
    expect(fetchAssets).toHaveBeenCalledTimes(calls)
  })

  it('has a menu for a photo, and one for all selected photos', async () => {
    renderLibrary()
    fireEvent.contextMenu(await tile('one'), { button: 2 })
    expect(screen.getByRole('menu', { name: 'Photo' })).toHaveTextContent('one.jpg')
    const share = screen.getByRole('menuitem', { name: /^Share gallery/ })
    expect(screen.getByRole('menuitem', { name: /^Export/ })).toAppearBefore(share)
    expect(share).toAppearBefore(screen.getByRole('menuitem', { name: 'Turn left' }))
    expect(screen.getByRole('menuitem', { name: 'Open in Alps' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Select' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(screen.queryByRole('menu')).toBeNull()

    // Not selected, so the menu is only for this one.
    fireEvent.contextMenu(await tile('two'), { button: 2 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Select' }))
    fireEvent.contextMenu(await tile('one'), { button: 2 })
    expect(screen.getByRole('menu')).toHaveTextContent('2 photos')
    for (const name of ['Add to project…', 'Export…', 'Share gallery…'])
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to trash' }))
    await waitFor(() => expect(moveToTrash).toHaveBeenCalledWith(['one', 'two']))
  })

  it('does not offer to turn a video', async () => {
    const video: ImageHubAsset = { ...photo('two'), type: 'VIDEO' }
    fetchAssets.mockResolvedValue({ assets: [photo('one'), video], total: 2 })
    renderLibrary()
    fireEvent.contextMenu(await tile('two'), { button: 2 })
    expect(screen.getByRole('menuitem', { name: 'Export…' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Turn/ })).toBeNull()
  })

  it('selects a photo that a finger holds', async () => {
    renderLibrary()
    const held = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    Object.defineProperty(held, 'pointerType', { value: 'touch' })
    fireEvent(await tile('two'), held)
    expect(held.defaultPrevented).toBe(true)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
  })

  it('has keys for the search and for ending the selection', async () => {
    renderLibrary()
    await tile('one')
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'l' })
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByText('2 selected')).toBeNull()
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.keyDown(document.body, { key: '/' })
    expect(screen.getByRole('searchbox', { name: 'Search photos' })).toHaveFocus()
  })

  it('moves only the selected library photos to the trash with Delete', async () => {
    renderLibrary()
    fireEvent.click(await tile('two'), { ctrlKey: true })
    expect(await tile('two')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(document.body, { key: 'Delete' })
    await waitFor(() => expect(moveToTrash).toHaveBeenCalledExactlyOnceWith(['two']))
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('shows few actions for selected photos, and the others in a menu', async () => {
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(await tile('one'))
    for (const name of ['Add to project', 'Export', 'Share gallery', 'Move to trash'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change capture date…' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More actions for the selected photos' }))
    expect(screen.getByRole('menuitem', { name: 'Change capture date…' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /^Export/ })).toBeNull()
  })

  it('leaves the filters their room on a small desktop', async () => {
    window.innerWidth = 1024
    renderLibrary()
    await tile('one')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByRole('button', { name: 'Select all' })).toBeInTheDocument()
    fireEvent.click(await tile('one'))
    for (const name of ['Add to project', 'Export', 'Done'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    for (const name of ['Select all', 'Share gallery', 'Move to trash'])
      expect(screen.queryByRole('button', { name })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More actions for the selected photos' }))
    expect(screen.getByRole('menuitem', { name: 'Share gallery…' })).toBeInTheDocument()
    const [first] = screen.getAllByRole('menuitem', { name: /^(Share gallery|Turn |New collage)/ })
    expect(first).toHaveAccessibleName(/^Share gallery/)
    expect(screen.getByRole('menuitem', { name: 'Move to trash' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Select all' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
  })

  it('keeps phone buttons short and marks dialogs in More (MENU-3)', async () => {
    window.innerWidth = 390
    setTexts(german.texts, german.fromServer)
    try {
      renderLibrary()
      await tile('one')
      fireEvent.click(screen.getByRole('button', { name: t('Select') }))
      fireEvent.click(await tile('one'))
      const bar = within(screen.getByRole('group', { name: 'Ausgewählte Fotos' }))
      expect(bar.getByRole('button', { name: 'Zum Projekt hinzufügen' })).toHaveTextContent(
        /^Hinzufügen$/
      )
      expect(bar.getByRole('button', { name: 'Exportieren' })).toHaveTextContent(/^Exportieren$/)
      fireEvent.click(bar.getByRole('button', { name: 'Weitere Aktionen' }))
      expect(screen.getByRole('menuitem', { name: 'Galerie teilen…' })).toBeInTheDocument()
    } finally {
      setTexts({})
    }
  })

  it('selects a range with shift', async () => {
    fetchAssets.mockResolvedValue({ assets: ['a', 'b', 'c', 'd'].map((id) => photo(id)), total: 4 })
    renderLibrary()
    await tile('a')
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(await tile('a'))
    fireEvent.click(await tile('c'), { shiftKey: true })
    expect(screen.getByText('3 selected')).toBeInTheDocument()
  })

  // The path in the design system (SEL-9, KEY-12) works by name and state alone.
  it.each([
    { width: 1440, language: 'en', count: '2 selected', name: 'Move to trash' },
    { width: 390, language: 'de', count: '2 ausgewählt', name: 'In den Papierkorb' },
  ])(
    'keeps the same targets through retry and undo at $width px ($language)',
    async ({ width, language, count, name }) => {
      window.innerWidth = width
      const all = { assets: [photo('one'), photo('two'), photo('three')], total: 3, buckets: [] }
      fetchAssets.mockResolvedValue(all)
      vi.mocked(moveToTrash).mockRejectedValueOnce(new Error('No connection'))
      const checkSelection = async () => {
        expect(
          await screen.findByText(count, { selector: '[aria-live="polite"]' })
        ).toBeInTheDocument()
        expect(await tile('one')).toHaveAttribute('aria-pressed', 'true')
        expect(await tile('two')).toHaveAttribute('aria-pressed', 'true')
        expect(await tile('three')).toHaveAttribute('aria-pressed', 'false')
      }
      try {
        if (language === 'de') setTexts(german.texts, german.fromServer)
        renderLibrary()
        await tile('one')
        fireEvent.click(screen.getByRole('button', { name: t('Select') }))
        fireEvent.click(await tile('one'))
        fireEvent.click(await tile('two'))
        await checkSelection()
        const actions =
          width === 390 ? within(screen.getByRole('group', { name: t('Selected photos') })) : screen
        fireEvent.click(actions.getByRole('button', { name }))
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('No connection')
        expect(moveToTrash).toHaveBeenCalledExactlyOnceWith(['one', 'two'])
        await checkSelection()

        fetchAssets.mockResolvedValue({ assets: [photo('three')], total: 1, buckets: [] })
        fireEvent.click(within(alert).getByRole('button', { name: t('Try again') }))
        const undo = await screen.findByRole('button', { name: t('Undo') })
        expect(undo.closest('[role="status"]')).toHaveTextContent(
          language === 'de' ? '2 Fotos in den Papierkorb gelegt.' : '2 photos moved to the trash.'
        )
        expect(moveToTrash).toHaveBeenCalledTimes(2)
        expect(moveToTrash).toHaveBeenLastCalledWith(['one', 'two'])
        expect(screen.queryByRole('button', { name: /^(one|two)\.jpg/ })).toBeNull()
        expect(await tile('three')).toBeVisible()
        fetchAssets.mockResolvedValue(all)
        fireEvent.click(undo)
        expect(await tile('one')).toBeVisible()
        expect(await tile('two')).toBeVisible()
        expect(restoreFromTrash).toHaveBeenCalledExactlyOnceWith(['one', 'two'])
      } finally {
        setTexts({})
      }
    }
  )

  it('shows the photos again if the server refuses', async () => {
    vi.mocked(moveToTrash).mockRejectedValueOnce(new Error('No connection'))
    renderLibrary()
    fireEvent.click(await tile('one'))
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    expect(await screen.findByText(/No connection/)).toBeInTheDocument()
    expect(await tile('one')).toBeInTheDocument()
    // The next photo is open.
    expect(screen.getByRole('dialog', { name: 'two.jpg' })).toBeInTheDocument()
  })
})
