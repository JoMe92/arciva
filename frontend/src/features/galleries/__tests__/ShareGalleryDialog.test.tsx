import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ShareGalleryDialog } from '../ShareGalleryDialog'
import { MemoryRouter } from 'react-router-dom'
import * as api from '../../../shared/api/galleries'
import { fetchGalleryHost, type GalleryHost } from '../../../shared/api/galleryHost'

vi.mock('../../../shared/api/galleries', async (original) => ({
  ...(await original<typeof api>()),
  createGallery: vi.fn(),
  fetchGalleries: vi.fn(),
  addToGallery: vi.fn(async () => undefined),
}))
vi.mock('../../../shared/api/galleryHost', async (original) => ({
  ...(await original<object>()),
  fetchGalleryHost: vi.fn(),
}))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { is_owner: true } }) }))

const CREATED = {
  id: 'one',
  title: 'Norway',
  downloads: false,
  expires_at: null,
  created_at: '2026-12-24T12:00:00Z',
  token: 'secret',
  total: 2,
  finished: 0,
  status: 'rendering' as const,
  error_message: null,
  has_password: false,
  views: 0,
  last_viewed_at: null,
  selection: false,
  selection_limit: null,
  selection_sent_at: null,
  selection_new: false,
  chosen: 0,
}
const open = (count = 2, title = 'Norway') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ShareGalleryDialog
          photoIds={Array.from({ length: count }, (_, index) => `p${index}`)}
          projectId="project"
          title={title}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
const create = () => screen.getByRole('button', { name: 'Create link' })
const submit = async () => {
  await waitFor(() => expect(create()).toBeEnabled())
  fireEvent.click(create())
}
const host = (connected: boolean) =>
  vi.mocked(fetchGalleryHost).mockResolvedValue({ connected } as GalleryHost)

describe('ShareGalleryDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    host(false)
    vi.mocked(api.createGallery).mockResolvedValue(CREATED)
    vi.mocked(api.fetchGalleries).mockResolvedValue([{ ...CREATED, finished: 1 }])
  })

  it('ends after 30 days and offers no downloads, unless this is changed', async () => {
    open()
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    const sent = vi.mocked(api.createGallery).mock.calls[0][0]
    expect(sent).toMatchObject({
      title: 'Norway',
      downloads: false,
      project_id: 'project',
      photo_ids: ['p0', 'p1'],
    })
    const days = (new Date(sent.expires_at!).getTime() - Date.now()) / 86_400_000
    expect(days).toBeCloseTo(30, 1)
  })

  it('protects the photos with a password', async () => {
    open()
    fireEvent.change(screen.getByLabelText(/Password for visitors/), {
      target: { value: 'fjord-2026' },
    })
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(vi.mocked(api.createGallery).mock.calls[0][0].password).toBe('fjord-2026')
  })

  it('gives the link while the photos are prepared', async () => {
    open()
    fireEvent.change(screen.getByLabelText('The link works'), { target: { value: 'always' } })
    await submit()
    expect(await screen.findByLabelText('Link')).toHaveValue(`${window.location.origin}/g/secret`)
    expect(vi.mocked(api.createGallery).mock.calls[0][0].expires_at).toBeNull()
    expect(await screen.findByText(/1 of 2 photos are ready/)).toBeInTheDocument()
    // The tests run on localhost.
    expect(screen.getByText(/only work on this computer/)).toBeInTheDocument()
  })

  it('selects the link if the browser does not offer the clipboard', async () => {
    open()
    await submit()
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(await screen.findByText(/The link is selected/)).toBeInTheDocument()
    expect(screen.getByLabelText('Link')).toHaveFocus()
  })

  it('uses the gallery host if one is connected', async () => {
    host(true)
    open()
    fireEvent.click(await screen.findByLabelText('Let visitors give stars'))
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(vi.mocked(api.createGallery).mock.calls[0][0]).toMatchObject({
      on_host: true,
      stars: true,
    })
    expect(await screen.findByRole('link', { name: 'Open the gallery' })).toHaveAttribute(
      'href',
      '/galleries/one'
    )
  })

  it('says how clients without access can see the photos', async () => {
    open()
    expect(await screen.findByText(/connect Arciva with Fly.io first/)).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(vi.mocked(api.createGallery).mock.calls[0][0].on_host).toBe(false)
  })

  it('adds the photos to a gallery that exists', async () => {
    open(2, '')
    await waitFor(() => expect(screen.getByLabelText('Gallery')).toBeInTheDocument())
    fireEvent.change(screen.getByLabelText('Gallery'), { target: { value: 'one' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to the gallery' }))
    await waitFor(() => expect(api.addToGallery).toHaveBeenCalledWith('one', ['p0', 'p1']))
    expect(api.createGallery).not.toHaveBeenCalled()
  })

  it('needs a title, and has a limit', () => {
    const { unmount } = open(2, '')
    expect(create()).toBeDisabled()
    unmount()
    open(501)
    expect(create()).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('up to 500 photos')
  })
})
