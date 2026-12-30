import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../shared/api/settings'
import { settingsToMove } from '../../shared/movedSettings'
import { sendNow } from '../../shared/saving/outbox'
import UpdateNotice from '../UpdateNotice'

const state = vi.hoisted(() => ({ owner: true, importing: false, android: false }))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'one', is_owner: state.owner } }),
}))
vi.mock('../../features/hub/importPhotos', () => ({
  useImporting: () => state.importing,
}))
vi.mock('../../shared/saving/outbox', () => ({ sendNow: vi.fn() }))
vi.mock('../../shared/native', async (original) => ({
  ...(await original<object>()),
  isNative: () => state.android,
}))
vi.mock('../../shared/api/settings', async (original) => ({
  ...(await original<object>()),
  fetchUpdateCheck: vi.fn(),
  fetchAndroidUpdate: vi.fn(),
  downloadUpdate: vi.fn(),
  downloadProgress: vi.fn(),
  installUpdate: vi.fn(),
}))

const windows: api.UpdateCheck = {
  enabled: true,
  version: '1.2.0',
  url: 'https://github.com/JoMe92/arciva/releases/tag/v1.2.0',
  size: 400,
  target: 'windows',
}
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const show = (offer?: api.UpdateCheck) => {
  const client = new QueryClient()
  if (offer) client.setQueryData(api.UPDATE_CHECK_KEY, offer)
  const view = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Link to="/library">Library</Link>
        <Link to="/trash">Trash</Link>
        <UpdateNotice />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const result = render(view())
  return { client, ...result, refresh: () => result.rerender(view()) }
}
beforeEach(() => {
  vi.resetAllMocks()
  Object.assign(state, { owner: true, importing: false, android: false })
  sessionStorage.setItem('arciva:window', 'test-key')
  vi.mocked(api.fetchUpdateCheck).mockResolvedValue(windows)
  vi.mocked(api.downloadProgress).mockResolvedValue(100)
  vi.mocked(sendNow).mockResolvedValue(true)
})
afterEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})

it('announces the desktop update on the first page without moving it or starting a download', async () => {
  show()
  expect(await screen.findByRole('status')).toHaveTextContent('Arciva 1.2.0 is available.')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Later' })).toBeNull()
  click('Install')
  expect(screen.getByRole('dialog', { name: 'Update Arciva to 1.2.0' })).toBeInTheDocument()
  expect(api.downloadUpdate).not.toHaveBeenCalled()
  expect(api.installUpdate).not.toHaveBeenCalled()
})

it('never switches an open startup dialog to a different release', async () => {
  const { client, refresh } = show()
  await screen.findByRole('status')
  click('Install')
  client.setQueryData(api.UPDATE_CHECK_KEY, { ...windows, version: '1.3.0' })
  refresh()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Library'))
  expect(screen.getByRole('status')).toHaveTextContent('Arciva 1.3.0 is available.')
  expect(api.downloadUpdate).not.toHaveBeenCalled()
})

it('keeps the offer on the next page and postpones both notices across visits', async () => {
  const { unmount } = show()
  await screen.findByRole('status')
  click('Close message')
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Library'))
  expect(screen.getByText(/1.2.0 is available/)).toBeInTheDocument()
  click('Later')
  const key = 'arciva:update:server:one:1.2.0'
  expect(localStorage.getItem(key)).not.toBeNull()
  expect(Object.keys(settingsToMove())).not.toContain(key)
  expect(screen.queryByRole('status')).toBeNull()
  unmount()
  const second = show()
  await waitFor(() => expect(second.client.getQueryData(api.UPDATE_CHECK_KEY)).toEqual(windows))
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Library'))
  expect(screen.queryByRole('status')).toBeNull()
  act(() => {
    second.client.setQueryData(api.UPDATE_CHECK_KEY, { ...windows, version: '1.3.0' })
  })
  expect(await screen.findByText(/1.3.0 is available/)).toBeInTheDocument()
  expect(api.downloadUpdate).not.toHaveBeenCalled()
})

it('waits for navigation in a browser even when the host is Windows', async () => {
  sessionStorage.clear()
  const { client } = show()
  await waitFor(() => expect(client.getQueryData(api.UPDATE_CHECK_KEY)).toEqual(windows))
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Library'))
  expect(button('How to update')).toBeInTheDocument()
})

it.each([
  { enabled: false },
  { enabled: true },
  { enabled: true, pending: true },
  { enabled: true, failed: true },
])('leaves later checks to the next page after starting with %o', async (state) => {
  const initial = { ...state, version: null, url: null }
  vi.mocked(api.fetchUpdateCheck).mockResolvedValue(initial)
  const { client, refresh } = show()
  await waitFor(() => expect(client.getQueryData(api.UPDATE_CHECK_KEY)).toEqual(initial))
  refresh()
  expect(screen.queryByRole('status')).toBeNull()
  client.setQueryData(api.UPDATE_CHECK_KEY, windows)
  refresh()
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Library'))
  expect(await screen.findByRole('button', { name: 'Later' })).toBeInTheDocument()
})

it('waits for imports, downloads with progress, and closes only after changes are saved', async () => {
  state.importing = true
  const { refresh } = show(windows)
  expect(screen.queryByRole('status')).toBeNull()
  state.importing = false
  refresh()
  fireEvent.click(screen.getByText('Library'))
  click('Install')
  expect(api.downloadUpdate).not.toHaveBeenCalled()
  let finish!: () => void
  vi.mocked(api.downloadUpdate).mockReturnValue(
    new Promise<void>((done) => {
      finish = done
    })
  )
  click('Download update')
  await waitFor(() => expect(screen.getByRole('progressbar')).toHaveValue(100))
  expect(api.installUpdate).not.toHaveBeenCalled()
  await act(async () => finish())
  vi.mocked(sendNow).mockResolvedValueOnce(false)
  click('Close and install')
  expect(await screen.findByRole('alert')).toHaveTextContent(/Try again when/)
  expect(api.installUpdate).not.toHaveBeenCalled()
  click('Close and install')
  await waitFor(() => expect(api.installUpdate).toHaveBeenCalledWith('1.2.0'))
})

it('lets the owner retry a failed Linux download or cancel without starting an installer', async () => {
  vi.mocked(api.downloadUpdate)
    .mockRejectedValueOnce(new Error('No connection'))
    .mockReturnValue(new Promise(() => {}))
  show({ ...windows, target: 'linux' })
  click('Install')
  click('Download update')
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection')
  click('Try again')
  const [version, signal] = vi.mocked(api.downloadUpdate).mock.calls[1]
  expect(version).toBe('1.2.0')
  click('Cancel')
  expect(signal.aborted).toBe(true)
  expect(api.installUpdate).not.toHaveBeenCalled()
})

it.each(['windows', 'server', 'desktop'] as const)(
  'guides a browser to update %s on the host',
  (target) => {
    sessionStorage.clear()
    show({ ...windows, target })
    click('How to update')
    expect(
      screen.getByRole('link', { name: 'Open the update guide' }).getAttribute('href')
    ).toContain(target === 'server' ? 'self-hosting.md#update' : 'desktop.md#update-and-remove')
    expect(api.downloadUpdate).not.toHaveBeenCalled()
  }
)

it('never offers server access to a second account, even with cached owner data', () => {
  state.owner = false
  show(windows)
  expect(api.fetchUpdateCheck).not.toHaveBeenCalled()
  expect(api.fetchAndroidUpdate).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')).toBeNull()
})

it('offers the Android package to a connected member independently of the server version', async () => {
  Object.assign(state, { android: true, owner: false })
  vi.mocked(api.fetchAndroidUpdate).mockResolvedValue('9.9.9')
  const { client } = show()
  await waitFor(() => expect(client.getQueryData(api.ANDROID_UPDATE_KEY)).toBe('9.9.9'))
  fireEvent.click(screen.getByText('Library'))
  expect(screen.getByRole('link', { name: 'Download for Android' })).toHaveAttribute(
    'href',
    'https://github.com/JoMe92/arciva/releases/download/v9.9.9/arciva-android.apk'
  )
  expect(api.fetchUpdateCheck).not.toHaveBeenCalled()
})
