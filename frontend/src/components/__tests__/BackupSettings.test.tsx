import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import BackupSettings from '../BackupSettings'
import { BACKUP_KEY, withRule, type BackupRule, type BackupStatus } from '../../shared/backup'
import german from '../../locales/de'
import { setTexts } from '../../shared/i18n'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

const app = window as Window & { Capacitor?: unknown }
let status: BackupStatus
let owner: string | undefined
let calls: [method: string, options: object][]

const rule = (changes: Partial<BackupRule> = {}): BackupRule => ({
  id: 'camera',
  albums: ['1'],
  project: null,
  title: null,
  mobileData: false,
  from: null,
  photos: 12,
  done: 12,
  waiting: 0,
  waitingBytes: 0,
  failed: [],
  leftOut: 0,
  lastAt: 0,
  waitsFor: null,
  projectGone: false,
  ...changes,
})

const failure = { name: 'movie.mp4', reason: 'The file cannot be read.' }
const tooLarge = [{ name: 'long.mp4', size: 9e9 }]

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
  setTexts({})
})

const show = (
  onLeave?: () => void,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BackupSettings exitLink={{ onClick: onLeave }} />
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
  const leave = vi.fn()
  show(leave)
  const details = await screen.findByRole('link', { name: 'Open “This phone”' })
  expect(details).toHaveAttribute('href', '/this-phone')
  expect(screen.getByRole('status')).toHaveTextContent('Update the app')
  expect(screen.queryByRole('switch')).toBeNull()
  fireEvent.click(details)
  expect(leave).toHaveBeenCalledOnce()
})

it.each([
  [
    { done: 11, failed: [failure], rules: [rule({ done: 11, failed: [failure] })] },
    '1 file could not be backed up.',
  ],
  [{ done: 11, rules: [rule({ done: 11, failed: [failure] })] }, '1 file could not be backed up.'],
  [{ photos: 13, failed: [failure] }, '1 file could not be backed up.'],
  [{ done: 11, tooLarge, rules: [rule({ done: 11 })] }, '1 file is too large for the server.'],
  [{ permitted: false, photos: undefined, done: undefined }, 'Allow it in the settings of Android'],
  [{ problem: 'signed-out' }, 'You were logged out.'],
  [{ rules: [rule({ waitsFor: 'permission' })] }, 'Allow it in the settings of Android'],
] as const)('shows the problem even with no waiting files (%#)', async (answer, message) => {
  Object.assign(status, { enabled: true, account: 'user', done: 12, rules: [rule()] }, answer)
  show()
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByText(/Everything is backed up|No uploads? pending/)).toBeNull()
  expect(screen.getByRole('link', { name: 'Open “This phone”' })).toHaveAttribute(
    'href',
    '/this-phone'
  )
})

it('distinguishes failures, size limits and waits in German without counting failures twice', async () => {
  setTexts(german.texts, german.fromServer)
  Object.assign(status, {
    enabled: true,
    account: 'user',
    photos: 15,
    done: 10,
    failed: [failure],
    tooLarge,
    rules: [
      rule({ done: 9, waiting: 2, failed: [failure] }),
      rule({ id: 'second', albums: ['2'], photos: 3, done: 1, waiting: 1 }),
    ],
  })
  show()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '1 Datei konnte nicht gesichert werden. 1 Datei ist zu groß für den Server.'
  )
  expect(screen.getByRole('status')).toHaveTextContent('3 Dateien warten.')
  expect(screen.getByRole('link', { name: '„Dieses Handy“ öffnen' })).toHaveAttribute(
    'href',
    '/this-phone'
  )
})

it.each([
  [{ enabled: false }, 'The backup is off.'],
  [{ rules: [], photos: undefined, done: undefined }, 'The backup status is unavailable.'],
  [
    { photos: 0, done: 0, rules: [rule({ photos: 0, done: 0 })] },
    'No files match the backup rules.',
  ],
  [{ done: undefined }, 'The backup status is unavailable.'],
  [{ rules: [rule({ done: 11 })] }, 'The backup status is unavailable.'],
  [{ photos: 13, tooLarge: [] }, '1 file waiting.'],
  [{ running: true }, 'Backing up now.'],
  [
    { uncovered: 6, rules: [rule({ leftOut: 2 })] },
    'No uploads pending for the 12 selected files.',
  ],
] as const)('reports only what is known about the selected files (%#)', async (answer, message) => {
  Object.assign(status, { enabled: true, account: 'user', done: 12, rules: [rule()] }, answer)
  show()
  await screen.findByRole('link', { name: 'Open “This phone”' })
  expect(screen.getByRole('status')).toHaveTextContent(message)
})

it('waits for new counts when the albums change', async () => {
  status = withRule(
    { ...status, enabled: true, account: 'user', done: 12, rules: [rule()] },
    rule({ albums: ['1', '2'] }),
    'camera'
  )
  show()
  await screen.findByRole('link')
  expect(screen.getByRole('status')).toHaveTextContent('Checking the backup…')
})

it('keeps failures and counts private when an older app cannot confirm the owner of the rules', async () => {
  owner = undefined
  Object.assign(status, {
    enabled: true,
    done: 10,
    failed: [failure],
    tooLarge,
    rules: [rule({ done: 10, failed: [failure] })],
  })
  show()
  await screen.findByRole('link')
  expect(screen.getByRole('status')).toHaveTextContent('Update the app')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('replaces an old count when a refresh fails and lets the user retry', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  Object.assign(status, { enabled: true, account: 'user', done: 12, rules: [rule()] })
  show(undefined, client)
  await screen.findByText('No uploads pending for the 12 selected files.')
  const bridge = app.Capacitor as { nativePromise: () => Promise<BackupStatus> }
  vi.spyOn(bridge, 'nativePromise').mockRejectedValueOnce(new Error('Unavailable'))
  await act(() => client.refetchQueries({ queryKey: BACKUP_KEY }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the backup status.')
  expect(screen.queryByText(/No uploads pending/)).toBeNull()
  expect(screen.getByRole('link')).toHaveAttribute('href', '/this-phone')
  status = { ...status, done: 11, rules: [rule({ done: 11, waiting: 1 })] }
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('1 file waiting.')).toBeInTheDocument()
})

it.each([
  [{ permitted: false }, /may not see all photos/],
  [{ photos: undefined }, /backup status is unavailable/],
  [{ done: 12 }, /No uploads pending for the 12 selected files/],
] as const)('keeps the inline backup of an app without rules (%#)', async (answer, message) => {
  Object.assign(status, { enabled: true }, answer)
  show()
  expect(await screen.findByText(message)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Back up now' })).toBeEnabled()
  expect(screen.queryByRole('link')).toBeNull()
  expect(screen.queryByText(/There are no photos/)).toBeNull()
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
