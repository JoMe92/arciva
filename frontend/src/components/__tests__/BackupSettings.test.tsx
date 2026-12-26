import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import BackupSettings from '../BackupSettings'
import type { BackupStatus } from '../../shared/backup'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

const app = window as Window & { Capacitor?: unknown }
let status: BackupStatus
let owner: string | undefined
let calls: [method: string, options: object][]

beforeEach(() => {
  calls = []
  owner = 'user'
  status = {
    enabled: false,
    mobileData: false,
    permitted: true,
    completedAt: 0,
    albums: [
      { id: '1', name: 'Camera', photos: 12, chosen: true },
      { id: '2', name: 'Screenshots', photos: 3, chosen: false },
    ],
    photos: 12,
    done: 0,
    failed: [],
  }
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (plugin: string, method: string, options: object) => {
      // An app from before names its account only here.
      if (plugin === 'ArcivaPhone') return { account: owner, photos: [] }
      calls.push([method, options])
      if (method === 'change') status = { ...status, ...options, albums: status.albums }
      return status
    },
  }
})

afterEach(() => {
  delete app.Capacitor
})

const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <BackupSettings />
      </MemoryRouter>
    </QueryClientProvider>
  )

it('is not there in a browser', () => {
  delete app.Capacitor
  expect(show().container).toBeEmptyDOMElement()
})

it('asks for the photos before it is turned on', async () => {
  show()
  const backup = await screen.findByRole('switch', { name: 'Back up new photos and videos' })
  expect(screen.queryByText('Albums')).toBeNull()
  fireEvent.click(backup)
  expect(await screen.findByText('0 of 12 photos backed up. 12 waiting.')).toBeInTheDocument()
  expect(calls.slice(1)).toEqual([
    ['allow', {}],
    ['change', { enabled: true }],
  ])
})

it('stays off without the permission', async () => {
  status.permitted = false
  show()
  fireEvent.click(await screen.findByRole('switch'))
  expect(await screen.findByRole('alert')).toHaveTextContent('may not see all photos')
  expect(calls.map(([method]) => method)).not.toContain('change')
  expect(screen.getByRole('switch')).not.toBeChecked()
})

it('changes the albums', async () => {
  status.enabled = true
  show()
  fireEvent.click(await screen.findByLabelText(/Screenshots/))
  await waitFor(() => expect(calls).toContainEqual(['change', { albums: ['1', '2'] }]))
})

it('shows what is going on and what went wrong', async () => {
  Object.assign(status, {
    enabled: true,
    done: 10,
    running: true,
    problem: 'signed-out',
    failed: [{ name: 'film.mp4', reason: 'The file is larger than 500 MB.' }],
    sending: { name: 'harbour.jpg', sent: 50, size: 200 },
  })
  show()
  expect(await screen.findByText('10 of 12 photos backed up. Backing up now.')).toBeInTheDocument()
  expect(screen.getByText(/harbour\.jpg · 25%/)).toBeInTheDocument()
  expect(screen.getByText(/You were logged out/)).toBeInTheDocument()
  expect(screen.getByText(/film\.mp4: The file is larger/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Back up now' })).toBeDisabled()
})

it('only leads to the page if the app knows rules', async () => {
  Object.assign(status, { enabled: true, rules: [] })
  show()
  expect(await screen.findByRole('link', { name: 'Open “This phone”' })).toHaveAttribute(
    'href',
    '/this-phone'
  )
  expect(screen.queryByRole('switch')).toBeNull()
})

it.each(['somebody-else', undefined])(
  'keeps what an older app sent for %s to itself',
  async (other) => {
    owner = other
    Object.assign(status, {
      enabled: true,
      done: 7,
      failed: [{ name: 'private.mp4', reason: 'Not a film.' }],
      sending: { name: 'secret.jpg', sent: 1, size: 2 },
    })
    show()
    const backup = await screen.findByRole('switch', { name: 'Back up new photos and videos' })
    if (other) expect(backup).not.toBeChecked()
    expect(Boolean(screen.queryByText(/^Another account backs up this phone/))).toBe(Boolean(other))
    expect(screen.queryByText(/private|secret|backed up\./)).toBeNull()
    expect(screen.queryByText(/could not be backed up/)).toBeNull()
  }
)
