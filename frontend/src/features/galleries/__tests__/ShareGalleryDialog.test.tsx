import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ShareGalleryDialog } from '../ShareGalleryDialog'
import { MemoryRouter } from 'react-router-dom'
import * as api from '../../../shared/api/galleries'
import {
  connectGalleryHost,
  fetchGalleryHost,
  type GalleryHost,
} from '../../../shared/api/galleryHost'

vi.mock('../../../shared/api/galleries', async (original) => ({
  ...(await original<typeof api>()),
  createGallery: vi.fn(),
  fetchGalleries: vi.fn(),
  addToGallery: vi.fn(async () => undefined),
  publishGallery: vi.fn(),
}))
vi.mock('../../../shared/api/galleryHost', async (original) => ({
  ...(await original<object>()),
  fetchGalleryHost: vi.fn(),
  connectGalleryHost: vi.fn(),
}))
const auth = vi.hoisted(() => ({ is_owner: true }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: auth }) }))
const server = vi.hoisted(() => ({ origin: '' }))
vi.mock('../../../shared/native', async (original) => {
  const real = await original<{ serverOrigin: () => string }>()
  return { ...real, serverOrigin: () => server.origin || real.serverOrigin() }
})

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
const here = async (name = /^Only on this computer/) =>
  fireEvent.click(await screen.findByRole('radio', { name }))
const submit = async () => {
  await waitFor(() => expect(create()).toBeEnabled())
  fireEvent.click(create())
}
const host = (connected: boolean) =>
  vi.mocked(fetchGalleryHost).mockResolvedValue({
    connected,
    address: connected ? 'https://my.fly.dev' : null,
  } as GalleryHost)
const sent = () => vi.mocked(api.createGallery).mock.calls[0][0]
const ONLINE = {
  ...CREATED,
  on_host: true,
  link: 'https://my.fly.dev/g/new',
  published: false,
  status: 'ready' as const,
  finished: 2,
}

describe('ShareGalleryDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.is_owner = true
    server.origin = ''
    host(false)
    vi.mocked(api.createGallery).mockResolvedValue(CREATED)
    vi.mocked(api.fetchGalleries).mockResolvedValue([{ ...CREATED, finished: 1 }])
  })

  it('ends after 30 days and offers no downloads, unless this is changed', async () => {
    open()
    await here()
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(sent()).toMatchObject({
      title: 'Norway',
      downloads: false,
      selection: false,
      on_host: false,
      project_id: 'project',
      photo_ids: ['p0', 'p1'],
    })
    const days = (new Date(sent().expires_at!).getTime() - Date.now()) / 86_400_000
    expect(days).toBeCloseTo(30, 1)
  })

  it('protects the photos with a password', async () => {
    open()
    fireEvent.change(screen.getByLabelText(/Password for visitors/), {
      target: { value: 'fjord-2026' },
    })
    await here()
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(vi.mocked(api.createGallery).mock.calls[0][0].password).toBe('fjord-2026')
  })

  it.each([
    [
      /^A client selects photos/,
      { selection: true, comments_allowed: true, downloads: false, full_size: false },
    ],
    [
      /^Deliver finished photos/,
      { selection: false, comments_allowed: false, downloads: true, full_size: true },
    ],
  ])('turns on what the purpose needs: %s', async (name, wanted) => {
    host(true)
    open()
    fireEvent.click(screen.getByRole('radio', { name }))
    // It can still be changed.
    fireEvent.click(await screen.findByLabelText('Let visitors give stars'))
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(sent()).toMatchObject({ ...wanted, stars: true, on_host: true })
  })

  it('offers the internet instead of a link that only works on this computer', async () => {
    open()
    await here()
    expect(screen.getByText(/only work in galleries on the internet/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('The link works'), { target: { value: 'always' } })
    await submit()
    expect(await screen.findByText(/This gallery is not on the internet yet/)).toBeInTheDocument()
    expect(sent().expires_at).toBeNull()
    expect(await screen.findByText(/1 of 2 photos are ready/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Put on the internet…' })).toHaveClass('btn--primary')
    expect(screen.getByRole('link', { name: 'View as a visitor' })).toHaveAttribute(
      'href',
      `${window.location.origin}/g/secret`
    )
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
    expect(screen.queryByLabelText('Link')).toBeNull()
  })

  it('puts it on the internet afterwards, and says that the link changes', async () => {
    host(true)
    vi.mocked(api.createGallery).mockResolvedValue({ ...CREATED, has_password: true })
    vi.mocked(api.fetchGalleries).mockResolvedValue([
      { ...CREATED, status: 'ready', has_password: true },
    ])
    vi.mocked(api.publishGallery).mockResolvedValue(ONLINE)
    open()
    await here()
    await submit()
    fireEvent.click(await screen.findByRole('button', { name: 'Put on the internet…' }))
    expect(await screen.findByText(/The link changes/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Password for visitors'), {
      target: { value: 'fjord-2026' },
    })
    vi.mocked(api.fetchGalleries).mockResolvedValue([{ ...ONLINE, uploaded: 1 }])
    fireEvent.click(screen.getByRole('button', { name: 'Put on the internet' }))
    expect(await screen.findByText(/has a new link/)).toBeInTheDocument()
    expect(api.publishGallery).toHaveBeenCalledWith('one', 'fjord-2026')
    expect(screen.getByLabelText('Link')).toHaveValue('https://my.fly.dev/g/new')
    expect(await screen.findByText(/1 of 2 photos are uploaded/)).toBeInTheDocument()
    // Nobody sees anything there yet.
    expect(screen.queryByRole('link', { name: 'View as a visitor' })).toBeNull()
  })

  it('sets up the internet in between, and keeps what was entered', async () => {
    open()
    fireEvent.click(screen.getByRole('radio', { name: /^A client selects photos/ }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Wedding' } })
    fireEvent.change(screen.getByLabelText('The link works'), { target: { value: '7' } })
    await waitFor(() => expect(fetchGalleryHost).toHaveBeenCalled())
    // The place is chosen, but does not work yet.
    expect(await screen.findByText(/To create the link, set up the internet/)).toBeInTheDocument()
    expect(create()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Set up now' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Another server' }))
    fireEvent.change(screen.getByLabelText('Address of the gallery host'), {
      target: { value: 'https://my.fly.dev' },
    })
    fireEvent.change(screen.getByLabelText('Key of the gallery host'), {
      target: { value: 'k'.repeat(43) },
    })
    host(true)
    vi.mocked(connectGalleryHost).mockResolvedValue({
      connected: true,
      address: 'https://my.fly.dev',
    } as GalleryHost)
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(screen.getByLabelText('Title')).toBeVisible())
    expect(screen.getByLabelText('Title')).toHaveValue('Wedding')
    expect(screen.getByLabelText('The link works')).toHaveValue('7')
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalled())
    expect(sent()).toMatchObject({ title: 'Wedding', selection: true, on_host: true })
  })

  it('goes back from the setup with Escape, and closes nothing', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Set up now' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(await screen.findByRole('dialog', { name: 'Share 2 photos' })).toBeInTheDocument()
  })

  it('tells others who can set it up', async () => {
    auth.is_owner = false
    open()
    await waitFor(() => expect(create()).toBeEnabled())
    expect(screen.getByText(/Only the owner of this server can do that/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /on the internet/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Set up now' })).toBeNull()
    await submit()
    expect(await screen.findByText(/Only the owner of this server can set/)).toBeInTheDocument()
    expect(sent().on_host).toBe(false)
    expect(screen.queryByRole('button', { name: 'Put on the internet…' })).toBeNull()
  })

  it('names the own network, where the link is of use', async () => {
    server.origin = 'http://192.168.1.5:8000'
    open()
    await submit()
    expect(await screen.findByLabelText('Link')).toHaveValue('http://192.168.1.5:8000/g/secret')
    expect(screen.getByText(/Only people in your own network/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toHaveClass('btn--primary')
    expect(screen.getByRole('button', { name: 'Put on the internet…' })).toHaveClass(
      'btn--secondary'
    )
  })

  it('has a message for others, without the password', async () => {
    server.origin = 'http://192.168.1.5:8000'
    const protectedOne = { ...CREATED, has_password: true, expires_at: '2999-01-02T12:00:00Z' }
    vi.mocked(api.createGallery).mockResolvedValue(protectedOne)
    vi.mocked(api.fetchGalleries).mockResolvedValue([protectedOne])
    open()
    fireEvent.change(screen.getByLabelText(/Password for visitors/), {
      target: { value: 'fjord-2026' },
    })
    await submit()
    // The browser of the tests has neither a clipboard nor a touch screen.
    fireEvent.click(await screen.findByRole('button', { name: 'Copy message' }))
    const text = await screen.findByLabelText('Message')
    expect(text).toHaveValue(
      'Here are the photos “Norway”:\nhttp://192.168.1.5:8000/g/secret\n\n' +
        'The link works until Jan 2, 2999.\n' +
        'The photos have a password. I will send it to you separately.'
    )
    expect(screen.queryByRole('button', { name: 'Send to…' })).toBeNull()
  })

  it('selects the link if the browser does not offer the clipboard', async () => {
    server.origin = 'http://192.168.1.5:8000'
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
    expect(await screen.findByRole('link', { name: 'Manage' })).toHaveAttribute(
      'href',
      '/galleries/one'
    )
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
