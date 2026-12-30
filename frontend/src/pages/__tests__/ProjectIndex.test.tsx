import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import ProjectIndex from '../ProjectIndex'
import * as uploads from '../../features/hub/importPhotos'
import {
  createProject,
  getProject,
  listProjects,
  updateProject,
  type ProjectApiResponse,
} from '../../shared/api/projects'
import { FIRST_PHOTOS, listProjectAssets, updateAssetPreview } from '../../shared/api/assets'
import { storePhotoOrder } from '../../shared/photoOrder'
import { restoreBackup } from '../../shared/api/backups'
import { rememberWelcome } from '../../features/moving/welcome'
import { ARCHIVE_KEY } from '../../features/projects/archive'
import { fetchImageHubAssets } from '../../shared/api/hub'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../shared/api/projects', () => ({
  listProjects: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
}))

vi.mock('../../shared/api/assets', async () => ({
  ...(await vi.importActual('../../shared/api/assets')),
  updateAssetPreview: vi.fn(async () => ({})),
}))

vi.mock('../../shared/api/backups', () => ({
  backupUrl: (id: string) => `/v1/projects/${id}/backup.zip`,
  restoreBackup: vi.fn(),
}))

vi.mock('../../shared/api/hub', () => ({ fetchImageHubAssets: vi.fn() }))

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual('react-router-dom')),
  useNavigate: () => mockNavigate,
}))

let server: ProjectApiResponse[]

const project = (id: string, title: string, archived = false): ProjectApiResponse => ({
  id,
  title,
  client: 'Client A',
  note: null,
  tags: [],
  archived,
  asset_count: 0,
  created_at: '2023-10-01T10:00:00Z',
  updated_at: '2023-10-01T10:00:00Z',
  preview_images: [],
})

const SwitchPage = () => <p>Switch {JSON.stringify(useLocation().state)}</p>

function renderPage(archiveMode = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<ProjectIndex archiveMode={archiveMode} />} />
            <Route path="/switch" element={<SwitchPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

async function openSettings(title: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${title}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Project settings' }))
  return within(await screen.findByRole('dialog'))
}

describe('ProjectIndex', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(fetchImageHubAssets).mockResolvedValue({ assets: [], total: 0 })
    server = [project('p1', 'Alps'), project('p2', 'Baltic', true)]
    vi.mocked(listProjects).mockImplementation(async () => server.map((item) => ({ ...item })))
    vi.mocked(updateProject).mockImplementation(async (id, patch) => {
      server = server.map((item) =>
        item.id === id ? ({ ...item, ...patch } as ProjectApiResponse) : item
      )
      return server.find((item) => item.id === id)!
    })
  })

  it.each([
    ['Projects', false, 'Alps'],
    ['Archive', true, 'Baltic'],
  ] as const)('keeps one title and scrolls the content of %s', async (title, archive, tile) => {
    renderPage(archive)
    await screen.findByText(tile)
    const main = screen.getByRole('main')
    const frame = main.parentElement!
    expect(frame).toHaveClass('app-screen', 'flex', 'flex-col')
    expect(main).toHaveClass('safe-x', 'min-h-0', 'flex-1', 'overflow-y-auto')
    const page = main.firstElementChild!
    expect(page).toHaveClass('page')
    const heading = () => screen.getByRole('heading', { level: 1 })
    expect(heading()).toHaveTextContent(title)
    expect(page.firstElementChild).toContainElement(heading())

    vi.stubGlobal('innerWidth', 390)
    try {
      fireEvent(window, new Event('resize'))
      expect(heading()).toHaveTextContent(title)
      expect(frame.firstElementChild).toContainElement(heading())
      const nav = screen.getByRole('navigation', { name: 'Main' })
      expect(nav.parentElement).toBe(frame)
      expect(nav).not.toHaveClass('fixed')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('has room for the search and the names with large letters on a phone', async () => {
    server = [project('1', 'Norway')]
    renderPage()
    const tile = (await screen.findByTestId('project-card-open-1')).closest('article')!
    expect(tile.parentElement).toHaveClass('large-letters:grid-cols-1')
    expect(screen.getByRole('search')).toHaveClass('large-letters:flex-wrap')
    expect(screen.getByRole('searchbox')).toHaveClass('large-letters:basis-full')
  })

  it('asks only for the chosen project while the workspace loads, in the saved order', async () => {
    storePhotoOrder('oldest')
    const fetch = vi.fn(async (url: string) => {
      void url
      return new Response('[]')
    })
    vi.stubGlobal('fetch', fetch)
    try {
      renderPage()
      const tile = await screen.findByTestId('project-card-open-p1')
      const requests = () => fetch.mock.calls.filter(([url]) => url.includes('/assets?'))
      expect(requests()).toHaveLength(0)
      fireEvent.click(tile)
      expect(requests()).toHaveLength(1)
      expect(requests()[0][0]).toContain('/v1/projects/p1/assets?sort=oldest&limit=200')
      await expect(listProjectAssets('p1', 'oldest', { limit: FIRST_PHOTOS })).resolves.toEqual([])
      expect(requests()).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('opens the first match with Enter in the search', async () => {
    renderPage()
    const search = screen.getByPlaceholderText('Search projects…')
    await screen.findByText('Alps')
    fireEvent.change(search, { target: { value: 'Alps' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(mockNavigate).toHaveBeenCalledWith('/projects/p1')
  })

  it('names the filters while their panel is closed, and removes them', async () => {
    server = [project('p1', 'Alps'), project('p3', 'Coast')]
    renderPage()
    await screen.findByText('Coast')
    const search = screen.getByRole('searchbox')
    search.focus()
    fireEvent.change(search, { target: { value: 'alps' } })
    expect(search).toHaveFocus()
    // It counts what its own window holds, and the search is beside it.
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Active filters' })).toHaveTextContent(
      '1 of 2 projects'
    )
    expect(screen.queryByText('Coast')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByText('Coast')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
  })

  it.each([false, true])(
    'returns to Filters after clearing no matches (archive %s)',
    async (archive) => {
      server = [project('p1', 'Alps', archive)]
      renderPage(archive)
      await screen.findByText('Alps')
      const search = screen.getByRole('searchbox')
      search.focus()
      fireEvent.change(search, { target: { value: 'absent' } })
      expect(search).toHaveFocus()
      const reset = screen.getByRole('button', { name: 'Clear filters' })
      reset.focus()
      fireEvent.click(reset)
      expect(screen.getByText('Alps')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
    }
  )

  it('filters in a window that says how many projects are left', async () => {
    server = [
      { ...project('p1', 'Alps'), tags: ['snow'] },
      { ...project('p3', 'Coast'), client: 'Client B', created_at: '2024-05-01T10:00:00Z' },
    ]
    renderPage()
    await screen.findByText('Coast')
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Filters' }))
    fireEvent.change(dialog.getByLabelText('Client'), { target: { value: 'Client A' } })
    fireEvent.click(dialog.getByRole('button', { name: 'snow' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Show 1 project' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Coast')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filters (2)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('button', { name: 'Show 2 projects' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '2024' } })
    expect(screen.queryByTestId('project-card-open-p1')).toBeNull()
    expect(screen.getByTestId('project-card-open-p3')).toBeInTheDocument()
  })

  it('tries again when the projects could not be loaded', async () => {
    vi.mocked(listProjects).mockRejectedValueOnce(new Error('The server is starting'))
    renderPage()
    expect(await screen.findByText(/The server is starting/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Alps')).toBeInTheDocument()
  })

  it.each([
    [390, 'New project or import photos'],
    [1440, 'Import photos or restore a backup'],
  ] as const)('SCREEN-3 offers direct import into the library at %i px', async (width, name) => {
    const start = vi.spyOn(uploads, 'startImport').mockImplementation(() => {})
    const previous = window.innerWidth
    try {
      window.innerWidth = width
      renderPage()
      await screen.findByText('Alps')
      const picker = screen.getByLabelText('Photos to import')
      const click = vi.spyOn(picker, 'click')
      const trigger = screen.getByRole('button', { name })
      expect(trigger.closest('header')?.parentElement).toHaveClass('app-screen')
      fireEvent.click(trigger)
      const entry = screen.getByRole('menuitem', { name: 'Import photos into the library' })
      expect(entry).toHaveAccessibleDescription('Choosing files starts the import.')
      fireEvent.click(entry)
      expect(click).toHaveBeenCalledOnce()
      expect(start).not.toHaveBeenCalled()
      const photo = new File(['photo'], 'one.jpg', { type: 'image/jpeg' })
      fireEvent.change(picker, { target: { files: [photo] } })
      expect(start).toHaveBeenCalledExactlyOnceWith([photo], expect.any(QueryClient))
      expect(mockNavigate).toHaveBeenCalledWith('/library')
    } finally {
      window.innerWidth = previous
      start.mockRestore()
    }
  })

  it('restores a backup from the menu beside "New project", and stays open meanwhile', async () => {
    let finish!: (made: ReturnType<typeof project>) => void
    vi.mocked(restoreBackup).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve))
    )
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Import photos or restore a backup' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore a backup…' }))
    const dialog = screen.getByRole('dialog', { name: 'Restore a backup' })
    const file = new File(['zip'], 'Coast.arciva.zip')
    fireEvent.change(within(dialog).getByLabelText('Backup file'), { target: { files: [file] } })
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(dialog).toBeInTheDocument()
    finish(project('p9', 'Coast'))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/projects/p9'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('creates a project with only a name', async () => {
    vi.mocked(createProject).mockResolvedValue(project('p3', 'Coast'))
    renderPage()
    fireEvent.click(screen.getByTestId('new-project-button'))
    const dialog = within(screen.getByRole('dialog', { name: 'New project' }))
    expect(dialog.getByLabelText('Project name')).toBeVisible()
    expect(dialog.getByLabelText('Description')).not.toBeVisible()
    expect(dialog.getByLabelText('New tag')).not.toBeVisible()
    fireEvent.click(dialog.getByRole('button', { name: 'Create project' }))
    expect(await dialog.findByText('Project name is required.')).toBeInTheDocument()
    fireEvent.change(dialog.getByLabelText('Project name'), { target: { value: ' Coast ' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Create project' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/projects/p3'))
    expect(vi.mocked(createProject).mock.calls[0][0]).toMatchObject({ title: 'Coast', tags: [] })
  })

  it('keeps what was typed if creating fails, also a tag that was not added', async () => {
    vi.mocked(createProject).mockRejectedValue(new Error('No connection'))
    renderPage()
    fireEvent.click(screen.getByTestId('new-project-button'))
    const dialog = within(screen.getByRole('dialog', { name: 'New project' }))
    fireEvent.change(dialog.getByLabelText('Project name'), { target: { value: 'Coast' } })
    fireEvent.click(dialog.getByText('Description, client and tags'))
    expect(dialog.getByLabelText('Client')).toBeVisible()
    fireEvent.change(dialog.getByLabelText('Client'), { target: { value: 'ACME' } })
    fireEvent.change(dialog.getByLabelText('New tag'), { target: { value: 'sea' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Create project' }))
    expect(await dialog.findByText(/No connection/)).toBeInTheDocument()
    expect(dialog.getByDisplayValue('Coast')).toBeInTheDocument()
    expect(vi.mocked(createProject).mock.calls[0][0]).toMatchObject({
      client: 'ACME',
      tags: ['sea'],
    })
  })

  it('restores a backup as a new project and opens it', async () => {
    let finish!: (made: ReturnType<typeof project>) => void
    vi.mocked(restoreBackup).mockRejectedValueOnce(new Error('The backup is damaged.'))
    vi.mocked(restoreBackup).mockImplementationOnce((_file, { onProgress }) => {
      onProgress(0.5)
      return new Promise((resolve) => (finish = resolve))
    })
    renderPage()
    fireEvent.click(screen.getByTestId('new-project-button'))
    const dialog = within(screen.getByRole('dialog', { name: 'New project' }))
    const file = new File(['zip'], 'Coast.arciva.zip')
    fireEvent.change(dialog.getByLabelText('Backup file'), { target: { files: [file] } })
    expect(await dialog.findByRole('alert')).toHaveTextContent('The backup is damaged.')

    fireEvent.change(dialog.getByLabelText('Backup file'), { target: { files: [file] } })
    expect(await dialog.findByText('Sending the backup: 50%')).toBeInTheDocument()
    expect(dialog.queryByRole('alert')).toBeNull()
    finish(project('p9', 'Coast'))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/projects/p9'))
    expect(vi.mocked(restoreBackup).mock.calls[1][0]).toBe(file)
  })

  it('offers a backup in the settings of a project', async () => {
    renderPage()
    const dialog = await openSettings('Alps')
    expect(dialog.getByRole('link', { name: 'Download a backup' })).toHaveAttribute(
      'href',
      expect.stringContaining('/v1/projects/p1/backup.zip')
    )
  })

  it('shows archived projects only in the archive', async () => {
    renderPage(true)
    expect(await screen.findByText('Baltic')).toBeInTheDocument()
    expect(screen.queryByText('Alps')).not.toBeInTheDocument()
  })

  it('links to the archive when every project is archived (FB-19)', async () => {
    server = [project('p2', 'Baltic', true)]
    renderPage()
    const main = within(screen.getByRole('main'))
    expect(
      await main.findByRole('heading', { name: 'All projects are in the archive' })
    ).toBeVisible()
    expect(main.getByRole('link', { name: 'Go to the archive' })).toHaveAttribute(
      'href',
      '/archive'
    )
    expect(main.queryByText('0 projects')).toBeNull()
    expect(main.queryByRole('button', { name: 'Create project' })).toBeNull()
    expect(updateProject).not.toHaveBeenCalled()
  })

  it('does not say "0 projects" before it asks a new account', async () => {
    let answer!: (page: Awaited<ReturnType<typeof fetchImageHubAssets>>) => void
    vi.mocked(fetchImageHubAssets).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    server = []
    renderPage()
    await waitFor(() => expect(fetchImageHubAssets).toHaveBeenCalled())
    expect(screen.queryByText('0 projects')).toBeNull()
    answer({ assets: [], total: 0 })
    expect(await screen.findByText(/^Switch/)).toBeInTheDocument()
  })

  it('asks a new account once which app it comes from', async () => {
    server = []
    renderPage()
    expect(await screen.findByText('Switch {"welcome":true}')).toBeInTheDocument()
  })

  it.each([
    ['photos', () => vi.mocked(fetchImageHubAssets).mockResolvedValue({ assets: [], total: 3 })],
    ['no answer', () => vi.mocked(fetchImageHubAssets).mockRejectedValue(new Error('Offline'))],
  ])('does not ask with %s', async (_, prepare) => {
    prepare()
    server = []
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No projects yet' })).toBeInTheDocument()
  })

  it('asks each account on a shared device', async () => {
    rememberWelcome('somebody-else')
    server = []
    renderPage()
    expect(await screen.findByText(/^Switch/)).toBeInTheDocument()
  })

  it('offers two ways to begin', async () => {
    rememberWelcome('test-user')
    server = []
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No projects yet' })).toBeInTheDocument()
    const picker = screen.getByLabelText('Photos to import') as HTMLInputElement
    const click = vi.spyOn(picker, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Import photos into the library' }))
    expect(click).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }))
    expect(await screen.findByRole('dialog', { name: 'New project' })).toBeInTheDocument()
  })

  it('explains an empty archive without offering to create a project', async () => {
    server = [project('p1', 'Alps')]
    renderPage(true)
    expect(await screen.findByText(/The archive is empty/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Create project' })).not.toBeInTheDocument()
  })

  it('archives on the server and can undo it', async () => {
    renderPage()
    const dialog = await openSettings('Alps')
    fireEvent.click(dialog.getByRole('button', { name: 'Archive' }))
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith('p1', { archived: true }))
    expect(screen.queryByText('Alps')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Go to the archive' })).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(updateProject).toHaveBeenLastCalledWith('p1', { archived: false }))
    expect(screen.getByText('Alps')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Go to the archive' })).toBeNull()
  })

  it('brings the project back if archiving fails', async () => {
    vi.mocked(updateProject).mockRejectedValue(new Error('Server is busy'))
    renderPage()
    const dialog = await openSettings('Alps')
    fireEvent.click(dialog.getByRole('button', { name: 'Archive' }))
    expect(await screen.findByText(/Server is busy/)).toBeInTheDocument()
    expect(screen.getByText('Alps')).toBeInTheDocument()
  })

  it('chooses another cover in the settings', async () => {
    const preview = (id: string, order: number) => ({
      asset_id: id,
      thumb_url: `/thumb/${id}.jpg`,
      order,
      width: 600,
      height: 400,
    })
    // The list only has the first one.
    const show = (...previews: ReturnType<typeof preview>[]) => {
      server[0].preview_images = previews.slice(0, 1)
      vi.mocked(getProject).mockResolvedValue({ ...server[0], preview_images: previews })
    }
    show(preview('a', 0), preview('b', 1))
    renderPage()
    const dialog = await openSettings('Alps')
    fireEvent.change(dialog.getByDisplayValue('Alps'), { target: { value: 'Dolomites' } })
    const other = await dialog.findByRole('button', { name: 'Preview image 2' })
    show(preview('b', 0), preview('a', 1))
    fireEvent.click(other)
    // Browsers drop the focus of a button that gets disabled.
    ;(document.activeElement as HTMLElement).blur()
    await waitFor(() =>
      expect(screen.getByTestId('project-card-open-p1').querySelector('img')!.src).toContain('/b.')
    )
    expect(updateAssetPreview).toHaveBeenCalledWith('p1', 'b', true, { makePrimary: true })
    // What was typed is still there.
    expect(dialog.getByDisplayValue('Dolomites')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
  })

  it('saves project details', async () => {
    renderPage()
    const dialog = await openSettings('Alps')
    fireEvent.change(dialog.getByDisplayValue('Alps'), { target: { value: 'Dolomites' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Done' }))
    expect(await screen.findByText('Dolomites')).toBeInTheDocument()
    // Without the texts that stay: they may be longer than the server accepts by now.
    expect(updateProject).toHaveBeenCalledWith('p1', { title: 'Dolomites', tags: [] })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('keeps the dialog open with a message if saving fails', async () => {
    vi.mocked(updateProject).mockRejectedValue(new Error('Server is busy'))
    renderPage()
    const dialog = await openSettings('Alps')
    fireEvent.change(dialog.getByDisplayValue('Alps'), { target: { value: 'Dolomites' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Done' }))
    expect(await dialog.findByText(/Server is busy/)).toBeInTheDocument()
    expect(screen.queryByText('Dolomites')).not.toBeInTheDocument()
    expect(screen.getByTestId('project-card-open-p1')).toHaveTextContent('Alps')
  })

  it('moves the archive of an earlier version to the server once', async () => {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(['p1', 'of another account']))
    renderPage()
    await waitFor(() => expect(screen.queryByText('Alps')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(localStorage.getItem(ARCHIVE_KEY)).toBe(JSON.stringify(['of another account']))
    )
    expect(updateProject).toHaveBeenCalledTimes(1)
    expect(updateProject).toHaveBeenCalledWith('p1', { archived: true })
  })

  it('archives a project with a right-click, and asks before deleting it', async () => {
    renderPage()
    fireEvent.contextMenu(await screen.findByTestId('project-card-open-p1'), { button: 2 })
    expect(screen.getByRole('menu', { name: 'Project' })).toHaveTextContent('Alps')
    // Each has its icon, or one name would stand apart from the others (D189).
    for (const entry of screen.getAllByRole('menuitem'))
      expect(entry.querySelector('svg')).not.toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete project…' }))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' })
    )
    fireEvent.contextMenu(screen.getByTestId('project-card-open-p1'), { button: 2 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith('p1', { archived: true }))
  })

  it('has keys for a new project and for the search', async () => {
    renderPage()
    await screen.findByText('Alps')
    fireEvent.keyDown(document.body, { key: '/' })
    const search = screen.getByPlaceholderText('Search projects…')
    expect(search).toHaveFocus()
    fireEvent.keyDown(search, { key: 'n' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'n' })
    expect(screen.getByRole('dialog', { name: 'New project' })).toBeInTheDocument()
  })
})
