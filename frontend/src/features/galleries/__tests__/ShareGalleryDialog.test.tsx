import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ShareGalleryDialog } from '../ShareGalleryDialog'
import { GalleryLink } from '../GalleryLink'
import { MemoryRouter } from 'react-router-dom'
import * as api from '../../../shared/api/galleries'
import {
  connectGalleryHost,
  fetchGalleryHost,
  fetchGalleryNeed,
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
  fetchGalleryNeed: vi.fn(),
  fetchGallerySpace: vi.fn(async () => ({ free_bytes: 1e9, day_bytes: 2e9 })),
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
const open = (count = 2, title = 'Norway', delivers?: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onClose = vi.fn()
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ShareGalleryDialog
          photoIds={Array.from({ length: count }, (_, index) => `p${index}`)}
          projectId="project"
          title={title}
          delivers={delivers}
          onClose={onClose}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return { ...view, client, onClose }
}
const create = () => screen.getByRole('button', { name: 'Create link' })
const add = () => screen.getByRole('button', { name: 'Add to the gallery' })
const chooseExisting = async () => {
  const gallery = await screen.findByRole('combobox', { name: 'Gallery' })
  fireEvent.change(gallery, { target: { value: 'one' } })
  return gallery
}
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
  afterEach(() => vi.unstubAllGlobals())

  beforeEach(() => {
    vi.clearAllMocks()
    auth.is_owner = true
    server.origin = ''
    host(false)
    vi.mocked(fetchGalleryNeed).mockResolvedValue({ stored_bytes: 500, download_bytes: 500 })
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

  it('keeps a failed delivery visible beside the retry and sends the same choices once', async () => {
    vi.mocked(api.createGallery).mockRejectedValueOnce(
      Object.assign(new Error('Server busy'), { status: 503 })
    )
    open(1)
    fireEvent.click(screen.getByRole('radio', { name: /^Deliver finished photos/ }))
    await here()
    await submit()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveFocus()
    const retry = screen.getByRole('button', { name: 'Try again' })
    expect(retry).toHaveAccessibleDescription(/Server busy/)
    expect(retry.closest('[role="dialog"]')).toContainElement(alert)
    expect(screen.getByLabelText('Title').closest('form')).not.toContainElement(alert)
    expect(screen.getByRole('radio', { name: /^Only on this computer/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /^Deliver finished photos/ })).toBeChecked()
    fireEvent.click(retry)
    await screen.findByRole('button', { name: 'Done' })
    expect(api.createGallery).toHaveBeenCalledTimes(2)
    expect(vi.mocked(api.createGallery).mock.calls[1][0]).toEqual(sent())
  })

  it('keeps both host warnings by Create link and returns from their details to the same draft', async () => {
    host(true)
    vi.mocked(fetchGalleryNeed).mockImplementation(async ({ full_size }) =>
      full_size
        ? { stored_bytes: 5e9, download_bytes: 3e9 }
        : { stored_bytes: 500, download_bytes: 500 }
    )
    open(1)
    fireEvent.click(screen.getByRole('radio', { name: /^Deliver finished photos/ }))
    const summary = await screen.findByRole('button', { name: /Low space · daily limit/ })
    const form = screen.getByLabelText('Title').closest('form')!
    expect(form).not.toContainElement(summary)
    const scroll = form.parentElement!.parentElement!
    scroll.scrollTop = 618
    expect(create()).toBeEnabled()
    fireEvent.click(summary)
    expect(scroll.scrollTop).toBe(0)
    expect(await screen.findByText(/probably do not fit/)).toBeVisible()
    expect(screen.getByText(/downloads pause/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Create link' })).toBeNull()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    const back = await screen.findByRole('button', { name: /Low space · daily limit/ })
    expect(back).toHaveFocus()
    expect(scroll.scrollTop).toBe(618)
    fireEvent.click(screen.getByRole('radio', { name: 'For screens' }))
    await waitFor(() => expect(back).toHaveTextContent('Space needed: 500 B'))
    expect(api.createGallery).not.toHaveBeenCalled()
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

  it('shows the preset that matches the actual permissions and clears it for a custom mix', async () => {
    open()
    await here()
    const preset = (name: RegExp) => screen.getByRole('radio', { name })
    expect(preset(/^Only show photos/)).toBeChecked()
    fireEvent.click(screen.getByLabelText('Offer a download button'))
    expect(preset(/^Only show photos/)).not.toBeChecked()
    expect(screen.getByText('Custom permissions')).toBeVisible()
    fireEvent.click(screen.getByRole('radio', { name: 'Full size' }))
    expect(preset(/^Deliver finished photos/)).toBeChecked()
    fireEvent.click(preset(/^Only show photos/))
    expect(screen.getByLabelText('Offer a download button')).not.toBeChecked()
    expect(screen.getByRole('heading', { name: 'Gallery details' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Link access' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Visitor permissions' })).toBeVisible()
  })

  it('never grants comments or marking places by changing selection by itself', async () => {
    open()
    await here()
    const select = screen.getByLabelText('Let visitors choose photos')
    const comments = screen.getByLabelText('Let visitors write comments and mark places')
    fireEvent.click(select)
    expect(comments).not.toBeChecked()
    fireEvent.click(comments)
    fireEvent.click(select)
    expect(comments).toBeChecked()
    fireEvent.click(comments)
    fireEvent.click(select)
    fireEvent.click(select)
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalledOnce())
    expect(sent()).toMatchObject({ selection: false, comments_allowed: false })
  })

  it('keeps hidden options for a change of mind but leaves them out of the decision', async () => {
    open()
    await here()
    const select = screen.getByLabelText('Let visitors choose photos')
    const downloads = screen.getByLabelText('Offer a download button')
    fireEvent.click(downloads)
    fireEvent.click(screen.getByRole('radio', { name: 'Full size' }))
    fireEvent.click(select)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } })
    for (const toggle of [select, downloads]) fireEvent.click(toggle)
    expect(screen.queryByRole('spinbutton')).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Full size' })).toBeNull()
    for (const toggle of [downloads, select]) fireEvent.click(toggle)
    expect(screen.getByRole('radio', { name: 'Full size' })).toBeChecked()
    expect(screen.getByRole('spinbutton')).toHaveValue(12)
    for (const toggle of [downloads, select]) fireEvent.click(toggle)
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalledOnce())
    expect(sent()).toMatchObject({
      downloads: false,
      full_size: false,
      selection: false,
      selection_limit: null,
    })
  })

  it('protects the message and audience on Escape, Cancel and Close, even behind another target', async () => {
    const { onClose } = open()
    await here()
    const field = screen.getByLabelText('Text for the visitors (optional)')
    const message = 'Please choose your favourites for the book before Sunday.'
    fireEvent.change(field, { target: { value: message } })
    field.focus()
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    const question = () => screen.getByRole('dialog', { name: 'Unsaved changes' })
    fireEvent.keyDown(question(), { key: 'Escape' })
    expect(field).toHaveFocus()
    expect(field).toHaveValue(message)
    expect(screen.getByRole('radio', { name: /^Only on this computer/ })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(question(), { key: 'Escape' })
    await chooseExisting()
    fireEvent.click(screen.getByRole('button', { name: 'Close Share 2 photos' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(api.createGallery).not.toHaveBeenCalled()
    expect(api.addToGallery).not.toHaveBeenCalled()
  })

  it('keeps the first question after the gallery field while the list loads', async () => {
    let finish!: (value: api.Gallery[]) => void
    vi.mocked(api.fetchGalleries).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { onClose } = open()
    expect(screen.getByText('Gallery')).toBeVisible()
    expect(screen.getByText('Loading the galleries…')).toBeVisible()
    finish([CREATED])
    expect(await screen.findByRole('combobox', { name: 'Gallery' })).toHaveDisplayValue(
      'New gallery'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('returns from the receipt to the control that opened the form', async () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    try {
      trigger.focus()
      const { onClose, unmount } = open()
      await here()
      await submit()
      const done = await screen.findByRole('button', { name: 'Done' })
      done.focus()
      fireEvent.click(done)
      expect(onClose).toHaveBeenCalledOnce()
      unmount()
      expect(trigger).toHaveFocus()
    } finally {
      trigger.remove()
    }
  })

  it('offers the internet instead of a link that only works on this computer', async () => {
    open()
    await here()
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
    fireEvent.click(await screen.findByRole('radio', { name: /^Another server/ }))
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

  it.each(['dialog', 'menu'])(
    'keeps the link after a failed share from the %s and treats cancellation quietly',
    async (source) => {
      server.origin = 'http://192.168.1.5:8000'
      const url = `${server.origin}/g/secret`
      const share = vi
        .fn()
        .mockRejectedValueOnce(new Error('private details'))
        .mockRejectedValueOnce(new DOMException('', 'AbortError'))
        .mockRejectedValueOnce(new Error())
      const writeText = vi.fn()
      vi.stubGlobal('matchMedia', () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
      vi.stubGlobal(
        'navigator',
        Object.assign(Object.create(navigator), { share, clipboard: { writeText } })
      )
      if (source === 'dialog') {
        open()
        await submit()
      } else {
        render(
          <QueryClientProvider client={new QueryClient()}>
            <MemoryRouter>
              <GalleryLink gallery={CREATED} menu={[]} onPublish={vi.fn()} />
            </MemoryRouter>
          </QueryClientProvider>
        )
      }
      const send = async () => {
        if (source === 'menu')
          fireEvent.click(screen.getByRole('button', { name: 'Actions for Norway' }))
        const action = await screen.findByRole(source === 'menu' ? 'menuitem' : 'button', {
          name: 'Send to…',
        })
        await act(async () => {
          fireEvent.click(action)
        })
      }
      await send()
      expect(screen.getByRole('alert')).toHaveTextContent(/could not share the link/i)
      expect(screen.getByRole('alert')).not.toHaveTextContent('private details')
      expect(screen.getByLabelText('Link')).toHaveValue(url)
      expect(writeText).not.toHaveBeenCalled()
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      })
      expect(share).toHaveBeenNthCalledWith(2, { title: 'Norway', url })
      expect(screen.queryByRole('alert')).toBeNull()
      await send()
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
      })
      expect(writeText).toHaveBeenCalledWith(url)
      expect(screen.queryByRole('alert')).toBeNull()
    }
  )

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
    await chooseExisting()
    fireEvent.click(add())
    await waitFor(() => expect(api.addToGallery).toHaveBeenCalledWith('one', ['p0', 'p1']))
    expect(api.createGallery).not.toHaveBeenCalled()
  })

  it('never creates a link when the selected gallery disappears on refresh', async () => {
    host(true)
    const { client } = open()
    const gallery = await chooseExisting()
    client.setQueryData(['galleries'], [{ ...CREATED, id: 'two', title: 'Sweden' }])
    await screen.findByRole('option', { name: 'Sweden' })

    await act(async () => {
      fireEvent.click(add())
    })
    expect(api.createGallery).not.toHaveBeenCalled()
    expect(api.addToGallery).not.toHaveBeenCalled()
    expect(add()).toBeDisabled()
    expect(gallery).toHaveDisplayValue('Norway')
    expect(gallery).toHaveAccessibleDescription(/no longer available/)
    expect(gallery).toBeInvalid()

    fireEvent.change(gallery, { target: { value: 'two' } })
    fireEvent.click(add())
    await waitFor(() => expect(api.addToGallery).toHaveBeenCalledWith('two', ['p0', 'p1']))
    expect(api.createGallery).not.toHaveBeenCalled()
  })

  it('requires an explicit choice to create a link when the last gallery disappears', async () => {
    host(true)
    const { client } = open(2, 'Wedding')
    fireEvent.change(screen.getByLabelText('The link works'), { target: { value: '7' } })
    const gallery = await chooseExisting()
    client.setQueryData(['galleries'], [])
    expect(await screen.findByRole('alert')).toHaveTextContent(/no longer available/)
    expect(gallery).toHaveDisplayValue('Norway')
    await act(async () => {
      fireEvent.submit(gallery.closest('form')!)
    })
    expect(api.addToGallery).not.toHaveBeenCalled()
    expect(api.createGallery).not.toHaveBeenCalled()

    fireEvent.change(gallery, { target: { value: '' } })
    expect(screen.getByLabelText('The link works')).toHaveValue('7')
    await submit()
    await waitFor(() => expect(api.createGallery).toHaveBeenCalledOnce())
    expect(sent()).toMatchObject({ title: 'Wedding', on_host: true })
  })

  it('offers to retry a failed list without losing a choice or sending photos', async () => {
    const { client } = open()
    const gallery = await chooseExisting()
    vi.mocked(api.fetchGalleries).mockRejectedValueOnce(new Error('No connection.'))
    void client.refetchQueries({ queryKey: ['galleries'] })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the galleries')
    expect(gallery).toHaveValue('one')
    expect(add()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(add()).toBeEnabled())
    expect(gallery).toHaveValue('one')
    expect(api.addToGallery).not.toHaveBeenCalled()
    expect(api.createGallery).not.toHaveBeenCalled()
  })

  it('distinguishes an initial failure from an empty list', async () => {
    host(true)
    vi.mocked(api.fetchGalleries).mockRejectedValueOnce(new Error('No connection.'))
    vi.mocked(api.fetchGalleries).mockResolvedValue([])
    open()
    expect(screen.getByText('Loading the galleries…')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the galleries')
    expect(create()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(create()).toBeEnabled())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(api.createGallery).not.toHaveBeenCalled()
  })

  it('does not need the list when delivering a selection as a new gallery', async () => {
    host(true)
    open(2, 'Finished photos', 'original')
    await waitFor(() => expect(create()).toBeEnabled())
    expect(api.fetchGalleries).not.toHaveBeenCalled()
    fireEvent.click(create())
    await waitFor(() => expect(api.createGallery).toHaveBeenCalledOnce())
    expect(sent()).toMatchObject({ delivers_id: 'original', downloads: true })
  })

  it('holds the target during submission and checks the list if the server lost it', async () => {
    let reject!: (error: Error) => void
    vi.mocked(api.addToGallery).mockImplementationOnce(
      () =>
        new Promise<void>((_, fail) => {
          reject = fail
        })
    )
    const { onClose } = open()
    const gallery = await chooseExisting()
    const form = gallery.closest('form')!
    fireEvent.click(add())
    fireEvent.submit(form)
    expect(await screen.findByRole('button', { name: 'Adding…' })).toBeDisabled()
    expect(gallery).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close Share 2 photos' })).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.submit(form)
    expect(onClose).not.toHaveBeenCalled()

    vi.mocked(api.fetchGalleries).mockResolvedValue([])
    reject(Object.assign(new Error('Gallery not found'), { status: 404 }))
    await waitFor(() => expect(gallery).toBeInvalid())
    expect(gallery).toBeEnabled()
    expect(add()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(api.addToGallery).toHaveBeenCalledOnce()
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
