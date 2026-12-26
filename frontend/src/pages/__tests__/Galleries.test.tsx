import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import Galleries from '../Galleries'
import { ThemeProvider } from '../../shared/theme'
import * as api from '../../shared/api/galleries'

vi.mock('../../shared/api/galleries', async (original) => ({
  ...(await original<typeof api>()),
  fetchGalleries: vi.fn(),
  changeGallery: vi.fn(),
  deleteGallery: vi.fn(),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const gallery = (patch: Partial<api.Gallery> = {}): api.Gallery => ({
  id: 'one',
  title: 'Norway',
  downloads: false,
  expires_at: '2999-01-02T12:00:00Z',
  created_at: '2026-12-24T12:00:00Z',
  token: 'secret',
  total: 2,
  finished: 2,
  status: 'ready',
  error_message: null,
  has_password: false,
  views: 0,
  last_viewed_at: null,
  selection: false,
  selection_limit: null,
  selection_sent_at: null,
  selection_new: false,
  chosen: 0,
  ...patch,
})

/** Opens the menu of a gallery, and chooses from it. */
const choose = async (title: string, entry: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${title}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: entry }))
}

function show(galleries: api.Gallery[]) {
  vi.mocked(api.fetchGalleries).mockResolvedValue(galleries)
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Galleries />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

describe('Galleries', () => {
  beforeEach(() => vi.clearAllMocks())

  it('gives the link, and none for a gallery that has ended', async () => {
    show([gallery(), gallery({ id: 'two', title: 'Old', expires_at: '2020-01-02T12:00:00Z' })])
    const links = await screen.findAllByLabelText('Link')
    expect(links.map((input) => (input as HTMLInputElement).value)).toEqual([
      `${window.location.origin}/g/secret`,
    ])
    expect(screen.getByText(/The link does not work any more/)).toBeInTheDocument()
    // What to do about it is in sight.
    expect(screen.getByRole('button', { name: 'Change Old' })).toBeInTheDocument()
    const pictures = [...document.querySelectorAll('li img')].map((img) => img.getAttribute('src'))
    expect(pictures).toHaveLength(4)
    expect(pictures[1]).toContain('/v1/galleries/one/photos/2/thumb')
  })

  it('keeps the password until it is removed', async () => {
    vi.mocked(api.changeGallery).mockResolvedValue(gallery())
    show([gallery({ has_password: true, views: 3 })])
    expect(await screen.findByText(/with password · opened 3 times/)).toBeInTheDocument()
    await choose('Norway', 'Change gallery…')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.changeGallery).toHaveBeenCalled())
    expect(vi.mocked(api.changeGallery).mock.calls[0][1].password).toBeUndefined()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await choose('Norway', 'Change gallery…')
    fireEvent.click(screen.getByRole('button', { name: 'Change or remove' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.changeGallery).toHaveBeenCalledTimes(2))
    expect(vi.mocked(api.changeGallery).mock.calls[1][1].password).toBe('')
  })

  it('keeps the end unless it is changed', async () => {
    vi.mocked(api.changeGallery).mockResolvedValue(gallery())
    show([gallery()])
    await choose('Norway', 'Change gallery…')
    const dialog = screen.getByRole('dialog', { name: 'Change gallery' })
    fireEvent.click(within(dialog).getByLabelText('Offer a download button'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(api.changeGallery).toHaveBeenCalledWith('one', {
        title: 'Norway',
        downloads: true,
        expires_at: '2999-01-02T12:00:00Z',
        selection: false,
        selection_limit: null,
      })
    )
  })

  it('leads to a selection that was sent without photos', async () => {
    const sent = { selection_sent_at: '2026-12-24T13:00:00Z', selection_new: true }
    show([gallery(), gallery({ id: 'two', title: 'Alps', ...sent })])
    expect(await screen.findByRole('button', { name: 'Selection of Alps' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Selection of Norway' })).toBeNull()
  })

  it('asks before it deletes', async () => {
    vi.mocked(api.deleteGallery).mockResolvedValue()
    show([gallery()])
    await choose('Norway', 'Delete gallery…')
    expect(api.deleteGallery).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete gallery' }))
    await waitFor(() => expect(api.deleteGallery).toHaveBeenCalledWith('one'))
    expect(await screen.findByText(/Its link does not work any more/)).toBeInTheDocument()
  })
})
