import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import Galleries from '../Galleries'
import german from '../../locales/de'
import { setTexts } from '../../shared/i18n'
import { ThemeProvider } from '../../shared/theme'
import * as api from '../../shared/api/galleries'
import { request } from '../../shared/api/request'

vi.mock('../../shared/api/galleries', async (original) => ({
  ...(await original<typeof api>()),
  fetchGalleries: vi.fn(),
  fetchFreshGalleries: vi.fn(),
  deleteGallery: vi.fn(),
}))
vi.mock('../../shared/api/request', async (original) => ({
  ...(await original<object>()),
  request: vi.fn(async () => ({})),
}))
vi.mock('../../shared/api/galleryHost', async (original) => ({
  ...(await original<object>()),
  fetchGalleryHost: vi.fn(async () => ({ connected: true, address: 'https://my.fly.dev' })),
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
  first_photos: [
    { number: 1, version: 1 },
    { number: 3, version: 2 },
  ],
  ...patch,
})

/** Opens the menu of a gallery, and chooses from it. */
const choose = async (title: string, entry: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${title}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: entry }))
}

const updates = () => vi.mocked(request).mock.calls.filter(([, init]) => init?.method === 'PUT')

/** Inspect the actual PUT body, including whether the password key is missing. */
async function save(name = 'Save') {
  fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(updates()).toHaveLength(1))
  const [path, init] = updates()[0]
  expect(path).toBe('/v1/galleries/one')
  return JSON.parse(String(init?.body)) as api.GalleryOptions
}

function show(galleries: api.Gallery[]) {
  vi.mocked(api.fetchGalleries).mockResolvedValue(galleries)
  vi.mocked(api.fetchFreshGalleries).mockResolvedValue(galleries)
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
    const online = { on_host: true, link: 'https://my.fly.dev/g/secret', published: true }
    show([
      gallery(online),
      gallery({ id: 'two', title: 'Old', expires_at: '2020-01-02T12:00:00Z' }),
    ])
    const links = await screen.findAllByLabelText('Link')
    expect(links.map((input) => (input as HTMLInputElement).value)).toEqual([online.link])
    expect(screen.getByText(/The link does not work any more/)).toBeInTheDocument()
    // What to do about it is in sight.
    expect(screen.getByRole('button', { name: 'Change Old' })).toBeInTheDocument()
    const pictures = [...document.querySelectorAll('li img')].map((img) => img.getAttribute('src'))
    expect(pictures).toHaveLength(4)
    expect(pictures[1]).toContain('/v1/galleries/one/photos/3/thumb?v=2')
  })

  it('offers the internet for a gallery that only opens on this computer', async () => {
    show([gallery()])
    expect(await screen.findByText(/only on this computer · until/)).toBeInTheDocument()
    expect(screen.getByText(/Clients cannot open galleries that are only/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Link')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Put on the internet…' }))
    expect(await screen.findByRole('dialog', { name: 'Put on the internet' })).toBeInTheDocument()
    expect(screen.getByText(/The link changes/)).toBeInTheDocument()
  })

  it('keeps the password by default and sends no password with other changes', async () => {
    show([gallery({ has_password: true, views: 3 })])
    expect(await screen.findByText(/with password · opened 3 times/)).toBeInTheDocument()
    await choose('Norway', 'Change gallery…')
    const choice = within(screen.getByRole('radiogroup', { name: 'Password for visitors' }))
    expect(choice.getByRole('radio', { name: 'Keep' })).toBeChecked()
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fjords' } })
    const body = await save()
    expect(body.title).toBe('Fjords')
    expect(body).not.toHaveProperty('password')
  })

  it('blocks empty, blank and short replacements even on form submission', async () => {
    show([gallery({ has_password: true })])
    await choose('Norway', 'Change gallery…')
    fireEvent.click(screen.getByRole('radio', { name: 'Replace' }))
    const input = screen.getByLabelText('New password')
    expect(input).toBeRequired()
    expect(input).toHaveAccessibleDescription(/at least 8 characters/)
    for (const value of ['', '        \u00a0', '  seven  ']) {
      fireEvent.change(input, { target: { value } })
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
      fireEvent.submit(input.closest('form')!)
    }
    expect(updates()).toHaveLength(0)
    fireEvent.click(screen.getByRole('radio', { name: 'Keep' }))
    expect(await save()).not.toHaveProperty('password')
  })

  it('keeps a replacement draft but sends it only when Replace is chosen', async () => {
    show([gallery({ has_password: true })])
    await choose('Norway', 'Change gallery…')
    fireEvent.click(screen.getByRole('radio', { name: 'Replace' }))
    const value = '  fjord and sea  '
    fireEvent.change(screen.getByLabelText('New password'), { target: { value } })
    fireEvent.click(screen.getByRole('radio', { name: 'Keep' }))
    expect(screen.queryByLabelText('New password')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Replace' }))
    expect(screen.getByLabelText('New password')).toHaveValue(value)
    expect((await save()).password).toBe('fjord and sea')
  })

  it('warns before removing the password and sends an empty string only on confirmation', async () => {
    show([gallery({ has_password: true })])
    await choose('Norway', 'Change gallery…')
    fireEvent.click(screen.getByRole('radio', { name: 'Remove' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/without a password/)
    expect(updates()).toHaveLength(0)
    expect((await save('Save and remove password')).password).toBe('')
  })

  it('lets the owner take back password removal in German on a phone', async () => {
    const width = window.innerWidth
    try {
      window.innerWidth = 390
      setTexts(german.texts, german.fromServer)
      show([gallery({ has_password: true })])
      fireEvent.click(await screen.findByRole('button', { name: 'Aktionen für Norway' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Galerie ändern…' }))
      const choice = within(screen.getByRole('radiogroup', { name: 'Passwort für Besucher' }))
      fireEvent.click(choice.getByRole('radio', { name: 'Entfernen' }))
      expect(screen.getByRole('alert')).toHaveTextContent(/ohne Passwort/)
      expect(screen.getByRole('button', { name: 'Speichern und Passwort entfernen' })).toBeEnabled()
      fireEvent.click(choice.getByRole('radio', { name: 'Behalten' }))
      expect(screen.queryByRole('alert')).toBeNull()
      expect(await save('Speichern')).not.toHaveProperty('password')
    } finally {
      setTexts({})
      window.innerWidth = width
    }
  })

  it('keeps download rights consistent with the save in flight and lets the owner retry', async () => {
    show([gallery()])
    await choose('Norway', 'Change gallery…')
    const rights = screen.getByLabelText('Offer a download button')
    fireEvent.click(rights)
    let fail!: () => void
    vi.mocked(request).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error('Save failed'))
        })
    )
    expect((await save()).downloads).toBe(true)
    await screen.findByRole('button', { name: 'Saving…' })
    expect(rights).toBeDisabled()
    expect(screen.getByLabelText('Title')).toBeDisabled()
    fail()
    const error = await screen.findByRole('alert')
    expect(error).toHaveFocus()
    expect(rights.closest('form')).not.toContainElement(error)
    const retry = screen.getByRole('button', { name: 'Try again' })
    expect(retry).toHaveAccessibleDescription(/Save failed/)
    expect(rights).toBeChecked()
    expect(rights).toBeEnabled()
    fireEvent.click(rights)
    expect(rights).not.toBeChecked()
    fireEvent.click(retry)
    await waitFor(() => expect(updates()).toHaveLength(2))
    expect(JSON.parse(String(updates()[1][1]?.body)).downloads).toBe(false)
  })

  it('keeps changes after declining to discard and sends only the active options', async () => {
    show([gallery({ selection: true, selection_limit: 12, full_size: true, downloads: true })])
    await choose('Norway', 'Change gallery…')
    fireEvent.click(screen.getByLabelText('Offer a download button'))
    fireEvent.click(screen.getByLabelText('Let visitors choose photos'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Unsaved changes' }), { key: 'Escape' })
    expect(updates()).toHaveLength(0)
    expect(await save()).toMatchObject({
      downloads: false,
      full_size: false,
      selection: false,
      selection_limit: null,
    })
  })

  it('keeps the end unless it is changed', async () => {
    show([gallery()])
    await choose('Norway', 'Change gallery…')
    const dialog = screen.getByRole('dialog', { name: 'Change gallery' })
    fireEvent.click(within(dialog).getByLabelText('Offer a download button'))
    expect(await save()).toMatchObject({
      title: 'Norway',
      downloads: true,
      expires_at: '2999-01-02T12:00:00Z',
      selection: false,
      selection_limit: null,
    })
  })

  it('leads to a selection that was sent without photos', async () => {
    const sent = { selection_sent_at: '2026-12-24T13:00:00Z', selection_new: true }
    show([gallery(), gallery({ id: 'two', title: 'Alps', ...sent })])
    expect(await screen.findByRole('button', { name: 'Selection of Alps' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Selection of Norway' })).toBeNull()
  })

  it('leads to the photos, and tells of news from the internet', async () => {
    const onHost = {
      on_host: true,
      link: 'https://my.fly.dev/#/g/secret',
      published: true,
      selection_new: true,
    }
    show([gallery(onHost)])
    expect(await screen.findByRole('link', { name: 'Norway' })).toHaveAttribute(
      'href',
      '/galleries/one'
    )
    expect(screen.getByText('New feedback')).toBeInTheDocument()
    expect(screen.getByText(/on the internet/)).toBeInTheDocument()
    expect(screen.getByLabelText('Link')).toHaveValue(onHost.link)
  })

  it('says when visitors of the internet have sent their selection', async () => {
    const sent = {
      on_host: true,
      link: 'x',
      published: true,
      selection: true,
      chosen: 2,
      selection_sent_at: '2026-12-24T13:00:00Z',
    }
    show([gallery(sent), gallery({ id: 'two', ...sent, still_choosing: 1 })])
    const [all, some] = await screen.findAllByRole('listitem')
    expect(all).toHaveTextContent('2 photos selected. The selection was sent on')
    expect(all).not.toHaveTextContent('so far')
    expect(some).toHaveTextContent('1 visitor is still choosing.')
    expect(some).toHaveTextContent('2 selected so far')
  })

  it('says when visitors do not see the gallery', async () => {
    show([
      gallery({ on_host: true, link: null }),
      gallery({ id: 'two', on_host: true, link: 'x', publish_problem: 'It is full.' }),
    ])
    expect(await screen.findByText(/No gallery host is connected/)).toBeInTheDocument()
    expect(screen.getByText(/It is full. Visitors do not see the latest state/)).toBeInTheDocument()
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
