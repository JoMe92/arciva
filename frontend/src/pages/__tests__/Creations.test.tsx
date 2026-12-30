import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Creations from '../Creations'
import NewCreationDialog from '../../features/creations/NewCreationDialog'
import ProjectDrafts from '../../features/creations/ProjectDrafts'
import { ThemeProvider } from '../../shared/theme'
import * as api from '../../shared/api/creations'

vi.mock('../../shared/api/creations', async (original) => ({
  ...(await original<typeof api>()),
  fetchCreations: vi.fn(),
  createCreation: vi.fn(),
  trashCreation: vi.fn(),
  restoreCreation: vi.fn(),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const summary: api.CreationSummary = {
  id: 'one',
  kind: 'collage',
  title: 'Summer',
  project_id: null,
  project_title: null,
  revision: 1,
  created_at: '2026-12-24T12:00:00Z',
  updated_at: '2026-12-24T12:00:00Z',
  size: { width: 100, height: 150, unit: 'mm' },
  page_count: 2,
  photo_count: 1,
  first_page: { background: '#ffffff', items: [] },
  thumbs: {},
}

const show = (page: React.ReactNode) =>
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={page} />
            <Route path="/creations/:id" element={<p>The editor</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )

describe('Creations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('deletes a draft and takes it back', async () => {
    vi.mocked(api.fetchCreations).mockResolvedValue([summary])
    vi.mocked(api.trashCreation).mockResolvedValue()
    vi.mocked(api.restoreCreation).mockResolvedValue()
    show(<Creations />)
    expect(await screen.findByText('Collage · 10 × 15 cm · 2 pages · 1 photo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Summer' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(vi.mocked(api.restoreCreation).mock.calls[0][0]).toBe('one'))
  })

  it('gives long draft names two lines and keeps the full name on each link and menu', async () => {
    const titles = ['Kleine Details am Meer im Sommer 2025', 'Kleine Details am Meer im Winter 2025']
    vi.mocked(api.fetchCreations).mockResolvedValue(
      titles.map((title, index) => ({ ...summary, id: String(index), kind: 'book', title }))
    )
    show(<Creations />)
    const list = await within(screen.getByRole('main')).findByRole('list')
    expect(list).toHaveClass('grid-cols-2', 'large-letters:grid-cols-1')
    const tiles = within(list).getAllByRole('listitem')
    for (const [index, title] of titles.entries()) {
      const tile = within(tiles[index])
      const link = tile.getByRole('link')
      expect(link).toHaveAccessibleName(new RegExp(title))
      expect(link).toHaveAttribute('href', `/creations/${index}`)
      expect(within(link).getByText(title)).toHaveClass('line-clamp-2', 'wrap-anywhere')
      const menu = tile.getByRole('button', { name: `Actions for ${title}` })
      expect(link).not.toContainElement(menu)
    }
    fireEvent.click(screen.getByRole('button', { name: `Actions for ${titles[1]}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open' }))
    expect(await screen.findByText('The editor')).toBeInTheDocument()
  })

  it('names the project of a draft', async () => {
    vi.mocked(api.fetchCreations).mockResolvedValue([
      { ...summary, kind: 'book', project_id: 'p1', project_title: 'Alps' },
    ])
    show(<Creations />)
    expect(await screen.findByText('Project: Alps')).toBeInTheDocument()
    expect(screen.getByText('Photo book · 10 × 15 cm · 2 pages · 1 photo')).toBeInTheDocument()
    expect(
      screen.getAllByRole('heading', { level: 1, name: 'Collages, books and films' })
    ).toHaveLength(1)
  })

  it('lists the drafts of a project in it, and starts a new one there', async () => {
    vi.mocked(api.fetchCreations).mockResolvedValue([
      { ...summary, project_id: 'p1', project_title: 'Alps' },
      // An older server answers with the drafts of all projects.
      { ...summary, id: 'two', title: 'Elsewhere', project_id: 'p2', project_title: 'Baltic' },
    ])
    const onNew = vi.fn()
    show(<ProjectDrafts projectId="p1" selectedCount={3} onNew={onNew} />)
    expect(await screen.findByRole('link', { name: /Summer/ })).toHaveAttribute(
      'href',
      '/creations/one'
    )
    expect(api.fetchCreations).toHaveBeenCalledWith('p1')
    expect(screen.queryByText('Elsewhere')).not.toBeInTheDocument()
    expect(screen.getByText('Starts with the 3 photos you selected.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New…' }))
    expect(onNew).toHaveBeenCalled()
  })

  it('says what belongs into the list of a project that has no drafts', async () => {
    vi.mocked(api.fetchCreations).mockResolvedValue([])
    show(<ProjectDrafts projectId="p1" selectedCount={0} onNew={vi.fn()} />)
    expect(await screen.findByText(/of this project appear here/)).toBeInTheDocument()
    expect(
      screen.getByText('Select the photos for it first, or start with an empty page.')
    ).toBeInTheDocument()
  })

  it('keeps the sent format visible while creating and unlocks it after failure', async () => {
    let fail!: () => void
    vi.mocked(api.createCreation).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error('Creation failed'))
        })
    )
    show(<NewCreationDialog photos={[]} projectId="p" title="Trip" onClose={vi.fn()} />)
    const format = screen.getByLabelText('Format')
    fireEvent.change(format, { target: { value: 'a4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await screen.findByRole('button', { name: 'Creating…' })
    expect(format).toBeDisabled()
    expect(screen.getByLabelText('Title')).toBeDisabled()
    fail()
    expect(await screen.findByRole('alert')).toHaveTextContent('Creation failed')
    expect(format).toBeEnabled()
    expect(format).toHaveValue('a4')
    expect(screen.getByLabelText('Title')).toHaveValue('Trip')
  })

  it('starts a draft with the chosen photos', async () => {
    vi.mocked(api.createCreation).mockResolvedValue({ id: 'new' } as api.Creation)
    const photos = ['a', 'b', 'c'].map((id) => ({ id, ratio: 1.5 }))
    show(<NewCreationDialog photos={photos} projectId="p" title="Trip" onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'a4' } })
    fireEvent.change(screen.getByLabelText(/Photos on a page/), { target: { value: '2' } })
    expect(screen.getByText('2 pages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('The editor')).toBeInTheDocument()
    const [sent] = vi.mocked(api.createCreation).mock.calls[0]
    expect(sent).toMatchObject({ kind: 'collage', title: 'Trip', project_id: 'p' })
    expect(sent.document.size).toEqual({ width: 210, height: 297, unit: 'mm' })
    expect(sent.document.pages.map(({ items }) => items.length)).toEqual([2, 1])
  })
})
