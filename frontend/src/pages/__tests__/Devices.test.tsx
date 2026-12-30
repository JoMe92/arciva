import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  changeHelper,
  changeHelping,
  createHelperCode,
  fetchHelpers,
  fetchHelping,
  letServerHelp,
  removeHelper,
  startHelping,
  stopHelping,
  tryWorkAgain,
  wakeHelper,
  type DevicesOverview,
  type Helper,
  type Helping,
} from '../../shared/api/helpers'
import { backUpNow, fetchBackup, type Backup } from '../../shared/api/backup'
import {
  checkStorage,
  confirmStorage,
  createStorageCode,
  fetchHomeStorage,
  keepOnlyAtHome,
  removeStorage,
  type StorageAgent,
} from '../../shared/api/homeStorage'
import { changeNetworkAccess, fetchNetworkAccess } from '../../shared/api/network'
import { fetchOriginalsPlace } from '../../shared/api/processing'
import { ThemeProvider } from '../../shared/theme'
import Devices from '../Devices'

const user = vi.hoisted(() => ({ id: 'u', is_owner: true }))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user, logout: vi.fn(), noteChange: vi.fn() }),
}))
vi.mock('../../shared/api/helpers', async (original) => ({
  ...(await original<object>()),
  changeHelper: vi.fn(),
  changeHelping: vi.fn(),
  createHelperCode: vi.fn(),
  fetchHelpers: vi.fn(),
  fetchHelping: vi.fn(),
  letServerHelp: vi.fn(),
  removeHelper: vi.fn(),
  startHelping: vi.fn(),
  stopHelping: vi.fn(),
  tryWorkAgain: vi.fn(),
  wakeHelper: vi.fn(),
}))
vi.mock('../../shared/api/backup', async (original) => ({
  ...(await original<object>()),
  backUpNow: vi.fn(),
  fetchBackup: vi.fn(),
}))
vi.mock('../../shared/api/homeStorage', async (original) => ({
  ...(await original<object>()),
  checkStorage: vi.fn(),
  confirmStorage: vi.fn(),
  createStorageCode: vi.fn(),
  fetchHomeStorage: vi.fn(),
  keepOnlyAtHome: vi.fn(),
  removeStorage: vi.fn(),
}))
vi.mock('../../shared/api/network', () => ({
  fetchNetworkAccess: vi.fn(),
  changeNetworkAccess: vi.fn(),
}))
vi.mock('../../shared/api/processing', () => ({ fetchOriginalsPlace: vi.fn() }))
vi.mock('../../shared/api/auth', () => ({
  DEVICES_KEY: ['auth', 'devices'],
  fetchDevices: vi.fn().mockResolvedValue([]),
  devicesSeen: vi.fn(),
  logOutDevice: vi.fn(),
  logOutOthers: vi.fn(),
}))

const DESK: Helper = {
  id: 'h1',
  name: 'Desk',
  system: 'win32',
  version: '1.0.0',
  ip_address: '192.0.2.7',
  state: 'working',
  created_at: '2026-12-01T10:00:00Z',
  last_seen_at: '2026-12-01T10:00:00Z',
  can_be_woken: false,
  wakes: false,
  woken_at: null,
  work: [
    {
      kind: 'develop',
      enabled: true,
      in_work: 2,
      done_today: 40,
      rests_until: null,
      problem: null,
    },
    {
      kind: 'recognize',
      enabled: false,
      in_work: 0,
      done_today: 0,
      rests_until: null,
      problem: null,
    },
  ],
}
const IDLE = {
  waiting: 0,
  in_work: 0,
  in_work_here: 0,
  done_today: 0,
  done_today_here: 0,
  failed: 0,
  failed_photos: [],
  seconds_left: null,
}
const OVERVIEW: DevicesOverview = {
  name: 'pi',
  version: '1.0.0',
  server_helps: false,
  helpers: [DESK],
  work: [
    { ...IDLE, kind: 'develop', waiting: 98, in_work: 2, done_today: 40, seconds_left: 300 },
    { ...IDLE, kind: 'recognize' },
  ],
}
const HELPING: Helping = {
  available: true,
  connected: false,
  removed: false,
  name: 'desk',
  server: null,
  active: true,
  with_computer: false,
  state: null,
  in_work: 0,
  done: 0,
  failed: 0,
  version: '1.0.0',
  server_version: null,
  problem: null,
  paused: false,
  hours: null,
  graphics: false,
  graphics_state: null,
  graphics_note: null,
}

const BACKUP: Backup = {
  made_at: '2026-12-24T03:00:00Z',
  size: 48_000_000,
  photos: 12345,
  folder: '/data/originals/arciva-backups',
  same_disk: false,
  running: false,
  problem: null,
  interval_hours: 24,
  late: false,
}

const NAS: StorageAgent = {
  id: 's1',
  name: 'NAS',
  is_main: true,
  state: 'connected',
  words: null,
  system: 'linux',
  version: '1.0.0',
  ip_address: null,
  last_seen_at: '2026-12-24T03:00:00Z',
  stored: 1200,
  stored_bytes: 5_000_000_000,
  only_there: 0,
  waiting: 36,
  free_bytes: 2_000_000_000_000,
  total_bytes: 4_000_000_000_000,
  limits: { read_bytes_a_day: 20e9, aside_a_day: 200, reserve_bytes: 5e9 },
  must_agree: 0,
  last_backup_at: new Date().toISOString(),
  problems: [],
}
const homeHas = (...agents: StorageAgent[]) =>
  vi
    .mocked(fetchHomeStorage)
    .mockResolvedValue({ only_at_home: false, server_nearly_full: false, agents })

const show = (path = '/devices') =>
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[path]}>
          <Devices />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )

beforeEach(() => {
  vi.clearAllMocks()
  user.is_owner = true
  vi.mocked(fetchHelpers).mockResolvedValue(OVERVIEW)
  homeHas()
  vi.mocked(fetchBackup).mockResolvedValue(BACKUP)
  vi.mocked(fetchHelping).mockResolvedValue({ ...HELPING, available: false })
  vi.mocked(fetchOriginalsPlace).mockResolvedValue({
    chosen: false,
    state: 'connected',
    folder: null,
  })
  vi.mocked(fetchNetworkAccess).mockResolvedValue({
    available: true,
    enabled: true,
    scope: 'home',
    urls: ['http://192.0.2.1:8000'],
  })
})

describe('the page of the owner', () => {
  it('shows who does what', async () => {
    show()
    const map = await screen.findByRole('list', { name: /work together/ })
    expect(within(map).getByText('pi')).toBeInTheDocument()
    expect(within(map).getByText('Desk')).toBeInTheDocument()
    expect(screen.getByText('2 photos in work, 40 photos done today')).toBeInTheDocument()
    expect(screen.getByText('100 photos left, about 5 minutes left')).toBeInTheDocument()
    expect(screen.getByText(/40 by helpers and 0 by the server/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Develop RAW photos' })).toHaveValue(40)
  })

  it('changes what a computer does', async () => {
    show()
    const kind = await screen.findByRole('switch', { name: 'Recognise people and things' })
    expect(kind).not.toBeChecked()
    fireEvent.click(kind)
    await waitFor(() =>
      expect(changeHelper).toHaveBeenCalledWith('h1', { kinds: { recognize: true } })
    )
    fireEvent.click(screen.getByRole('switch', { name: /^Pause/ }))
    await waitFor(() => expect(changeHelper).toHaveBeenCalledWith('h1', { paused: true }))
    fireEvent.click(screen.getByRole('switch', { name: /The server works as well/ }))
    await waitFor(() => expect(vi.mocked(letServerHelp).mock.calls[0][0]).toBe(true))
  })

  it('renames and removes it', async () => {
    show()
    const open = async (entry: string) => {
      fireEvent.click(await screen.findByRole('button', { name: 'Actions for Desk' }))
      fireEvent.click(await screen.findByRole('menuitem', { name: entry }))
    }
    await open('Rename…')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Studio' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    await waitFor(() => expect(changeHelper).toHaveBeenCalledWith('h1', { name: 'Studio' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await open('Remove…')
    expect(removeHelper).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(removeHelper).toHaveBeenCalledWith('h1'))
  })

  it.each([
    [{ state: 'outdated' as const, version: '0.9.0' }, /has version 0.9.0, but this server has/],
    [{ state: 'away' as const, last_seen_at: null }, /goes on as soon as it is there again/],
    [{ state: 'resting' as const }, /failed one after the other/],
  ])('explains %o', async (change, text) => {
    vi.mocked(fetchHelpers).mockResolvedValue({ ...OVERVIEW, helpers: [{ ...DESK, ...change }] })
    show()
    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('wakes a computer that sleeps', async () => {
    const asleep: Helper = { ...DESK, state: 'away', can_be_woken: true }
    vi.mocked(fetchHelpers).mockResolvedValue({ ...OVERVIEW, helpers: [asleep] })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Wake up' }))
    expect(await screen.findByText(/If it wakes, it appears here/)).toBeInTheDocument()
    expect(wakeHelper).toHaveBeenCalledWith('h1')
    fireEvent.click(screen.getByRole('switch', { name: /^Wake it when there is much/ }))
    await waitFor(() => expect(changeHelper).toHaveBeenCalledWith('h1', { wakes: true }))
  })

  it('does not offer to wake what it cannot', async () => {
    vi.mocked(fetchHelpers).mockResolvedValue({
      ...OVERVIEW,
      helpers: [{ ...DESK, state: 'away' }],
    })
    show()
    expect(await screen.findByRole('switch', { name: /^Pause/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Wake up' })).not.toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /^Wake it/ })).not.toBeInTheDocument()
  })

  it('names photos that failed, and tries them again', async () => {
    const failed = { failed: 3, failed_photos: [{ asset_id: 'a', name: 'IMG_1.CR3' }] }
    const work = [{ ...OVERVIEW.work[0], ...failed }, OVERVIEW.work[1]]
    vi.mocked(fetchHelpers).mockResolvedValue({ ...OVERVIEW, work })
    show()
    expect(await screen.findByText(/IMG_1.CR3 and 2 more/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(tryWorkAgain).toHaveBeenCalledWith('develop'))
  })

  it('shows a code, and notices the new computer', async () => {
    vi.mocked(fetchHelpers).mockResolvedValueOnce({ ...OVERVIEW, helpers: [] })
    vi.mocked(fetchHelpers).mockResolvedValue(OVERVIEW)
    vi.mocked(createHelperCode)
      .mockRejectedValueOnce(new Error('The current password is wrong.'))
      .mockResolvedValue({
        code: 'ABCD-EFGH',
        expires_at: new Date(Date.now() + 570_000).toISOString(),
      })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a computer…' }))
    const password = await screen.findByLabelText('Your own password')
    fireEvent.change(password, { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show the code' }))
    expect(await screen.findByText('The current password is wrong.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show the code' }))
    expect(await screen.findByText('ABCD-EFGH')).toBeInTheDocument()
    expect(
      screen.getByText('Settings → Server → Devices → Show devices → Help another Arciva')
    ).toBeVisible()
    // Not "localhost", which would lead the other computer to itself.
    expect(screen.getByText('http://192.0.2.1:8000')).toBeInTheDocument()
    expect(screen.getByText(/not encrypted/)).toBeInTheDocument()
    expect(
      await screen.findByText(/Desk is connected/, undefined, { timeout: 5_000 })
    ).toBeInTheDocument()
  })

  it('asks for the password again when the code has expired', async () => {
    vi.mocked(createHelperCode).mockResolvedValue({
      code: 'ABCD-EFGH',
      expires_at: new Date(Date.now() - 1).toISOString(),
    })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a computer…' }))
    fireEvent.change(await screen.findByLabelText('Your own password'), {
      target: { value: 'secret' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Show the code' }))
    expect(await screen.findByText('The code has expired.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Get a new code' }))
    expect(await screen.findByLabelText('Your own password')).toBeInTheDocument()
  })
})

describe('the server address for another device', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(['Connect a computer…', 'Connect a storage…'])(
    'points to the owner password and clears only its error in %s',
    async (name) => {
      const problem = 'The current password is wrong.'
      vi.mocked(createHelperCode).mockRejectedValue(new Error(problem))
      vi.mocked(createStorageCode).mockRejectedValue(new Error(problem))
      show()
      fireEvent.click(await screen.findByRole('button', { name }))
      const password = await screen.findByLabelText('Your own password')
      fireEvent.change(password, { target: { value: 'first' } })
      const submit = screen.getByRole('button', { name: 'Show the code' })
      submit.focus()
      fireEvent.click(submit)
      await screen.findByText(problem)
      expect(password).toHaveFocus()
      expect(password).toHaveAccessibleDescription(problem)
      expect(password).toHaveAttribute('aria-invalid', 'true')
      fireEvent.change(password, { target: { value: 'second' } })
      await waitFor(() => expect(screen.queryByText(problem)).toBeNull())
      expect(password).not.toHaveAttribute('aria-invalid')
    }
  )

  it.each([
    [
      'Connect a computer…',
      'Copy both as a link',
      'https://photos.example.org:8443/devices#connect=ABCD-EFGH',
    ],
    [
      'Connect a storage…',
      'Copy',
      'arciva storage connect --server https://photos.example.org:8443 --code ABCD-EFGH --folder /photos',
    ],
  ])('uses the server of the iPhone app for %s', async (name, copy, expected) => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { userAgent: 'iPhone', clipboard: { writeText } })
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      server: 'https://photos.example.org:8443',
      nativePromise: vi.fn().mockResolvedValue({}),
    })
    const code = { code: 'ABCD-EFGH', expires_at: new Date(Date.now() + 600_000).toISOString() }
    vi.mocked(createHelperCode).mockResolvedValue(code)
    vi.mocked(createStorageCode).mockResolvedValue(code)
    show()
    fireEvent.click(await screen.findByRole('button', { name }))
    fireEvent.change(await screen.findByLabelText('Your own password'), {
      target: { value: 'secret' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Show the code' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.click(await dialog.findByRole('button', { name: copy }))
    expect(writeText).toHaveBeenCalledWith(expected)
    const shown = copy === 'Copy' ? expected : 'https://photos.example.org:8443'
    expect(dialog.getByText(shown)).toBeVisible()
    expect(dialog.queryByText(/not encrypted/)).toBeNull()
    expect(fetchNetworkAccess).not.toHaveBeenCalled()
    writeText.mockRejectedValueOnce(new Error('Denied'))
    fireEvent.click(dialog.getByRole('button', { name: copy }))
    expect(await dialog.findByText(/is selected. Copy it from here/)).toBeVisible()
    expect(window.getSelection()?.toString()).toBe(expected)
  })

  it.each(['Connect a computer…', 'Connect a storage…'])(
    'points to the network settings before asking for a code for %s',
    async (name) => {
      vi.mocked(fetchNetworkAccess).mockResolvedValue({
        available: true,
        enabled: false,
        scope: null,
        urls: [],
      })
      show()
      fireEvent.click(await screen.findByRole('button', { name }))
      const dialog = within(await screen.findByRole('dialog'))
      expect(dialog.queryByRole('button', { name: 'Show the code' })).toBeNull()
      expect(await dialog.findByText(/Settings → Server → Phone and other devices/)).toBeVisible()
      expect(dialog.queryByLabelText('Your own password')).toBeNull()
      expect(createHelperCode).not.toHaveBeenCalled()
      expect(createStorageCode).not.toHaveBeenCalled()
      expect(changeNetworkAccess).not.toHaveBeenCalled()
    }
  )

  it('checks again before using an address from a previous network', async () => {
    show()
    const open = await screen.findByRole('button', { name: 'Connect a storage…' })
    fireEvent.click(open)
    await screen.findByLabelText('Your own password')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    vi.mocked(fetchNetworkAccess).mockResolvedValue({
      available: true,
      enabled: true,
      scope: 'home',
      urls: [],
    })
    fireEvent.click(open)
    expect(screen.queryByLabelText('Your own password')).toBeNull()
    expect(await screen.findByText(/Settings → Server → Phone and other devices/)).toBeVisible()
    expect(changeNetworkAccess).not.toHaveBeenCalled()
  })

  it('explains how to reconnect when the server is managed outside Arciva', async () => {
    vi.mocked(fetchNetworkAccess).mockResolvedValue({
      available: false,
      enabled: false,
      scope: null,
      urls: [],
    })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a storage…' }))
    expect(
      await screen.findByText(/Open Arciva with the address that your other devices use/)
    ).toBeVisible()
    expect(screen.queryByText(/Phone and other devices/)).toBeNull()
    expect(screen.queryByText(/arciva storage connect/)).toBeNull()
  })

  it('can check network access again after a failed request', async () => {
    vi.mocked(fetchNetworkAccess).mockRejectedValueOnce(new Error('No connection to Arciva.'))
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a computer…' }))
    const alert = await within(screen.getByRole('dialog')).findByRole('alert')
    expect(alert).toHaveTextContent('No connection to Arciva.')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Your own password')).toBeVisible()
    expect(changeNetworkAccess).not.toHaveBeenCalled()
  })
})

it('shows others only their own devices', async () => {
  user.is_owner = false
  show()
  expect(await screen.findByText('Phones and browsers')).toBeInTheDocument()
  expect(screen.queryByText('Computers that help')).not.toBeInTheDocument()
  expect(fetchHelpers).not.toHaveBeenCalled()
  expect(fetchHelping).not.toHaveBeenCalled()
})

describe('this computer as a helper', () => {
  it('connects with a link', async () => {
    vi.mocked(fetchHelping).mockResolvedValue(HELPING)
    vi.mocked(startHelping)
      .mockRejectedValueOnce(new Error('The server does not answer.'))
      .mockResolvedValue({
        ...HELPING,
        connected: true,
        server: 'http://192.0.2.1:8000',
        state: 'ready',
      })
    show()
    fireEvent.change(await screen.findByLabelText('Address or link'), {
      target: { value: 'http://192.0.2.1:8000/devices#connect=ABCD-EFGH' },
    })
    expect(screen.getByLabelText('Address or link')).toHaveValue('http://192.0.2.1:8000')
    expect(screen.getByLabelText('Code')).toHaveValue('ABCD-EFGH')
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('The server does not answer.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('http://192.0.2.1:8000')).toBeInTheDocument()
    expect(vi.mocked(startHelping).mock.calls[1][0]).toEqual({
      server: 'http://192.0.2.1:8000',
      code: 'ABCD-EFGH',
      name: 'desk',
      with_computer: true,
    })
  })

  it.each([
    ['untried' as const, null, /tried with the first photo/],
    ['used' as const, 'Card X', /In use: Card X/],
    ['unusable' as const, 'It did not answer.', /did not answer. The processor does it/],
  ])('says what became of the graphics card: %s', async (state, note, text) => {
    const connected: Helping = { ...HELPING, connected: true, server: 'http://pi', state: 'ready' }
    vi.mocked(fetchHelping).mockResolvedValue(connected)
    vi.mocked(changeHelping).mockResolvedValue({
      ...connected,
      graphics: true,
      graphics_state: state,
      graphics_note: note,
    })
    show()
    const card = await screen.findByRole('switch', { name: /^Use the graphics card/ })
    expect(card).not.toBeChecked()
    fireEvent.click(card)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(vi.mocked(changeHelping).mock.calls[0][0]).toEqual({ graphics: true })
  })

  it('helps at certain hours, and goes on after a pause', async () => {
    const connected: Helping = {
      ...HELPING,
      connected: true,
      server: 'http://pi',
      state: 'paused_here',
      paused: true,
    }
    vi.mocked(fetchHelping).mockResolvedValue(connected)
    vi.mocked(changeHelping).mockImplementation(async (change) => ({ ...connected, ...change }))
    show()
    fireEvent.click(await screen.findByRole('switch', { name: /^Only at certain hours/ }))
    const until = await screen.findByLabelText('Until')
    expect(until).toHaveValue('07:00')
    await waitFor(() => expect(until).toBeEnabled())
    fireEvent.blur(until, { target: { value: '22:00' } })
    fireEvent.blur(until, { target: { value: '' } })
    fireEvent.blur(until, { target: { value: '06:30' } })
    await waitFor(() => expect(screen.getByLabelText('Until')).toHaveValue('06:30'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Go on' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Go on' }))
    await waitFor(() =>
      expect(vi.mocked(changeHelping).mock.calls.map(([change]) => change)).toEqual([
        { hours: '22:00-07:00' },
        { hours: '22:00-06:30' },
        { paused: false },
      ])
    )
  })

  it('stops helping, and says if the server does not know', async () => {
    const connected: Helping = {
      ...HELPING,
      connected: true,
      server: 'http://pi',
      state: 'outdated',
      server_version: '2.0.0',
    }
    vi.mocked(fetchHelping).mockResolvedValue(connected)
    vi.mocked(changeHelping).mockResolvedValue({ ...connected, active: false, state: 'stopped' })
    vi.mocked(stopHelping).mockResolvedValue({ server_knows: false })
    show()
    expect(await screen.findByText(/has version 2.0.0, this one has 1.0.0/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: /^Help/ }))
    expect(await screen.findByText(/does not help at the moment/)).toBeInTheDocument()
    expect(vi.mocked(changeHelping).mock.calls[0][0]).toEqual({ active: false })
    fireEvent.click(screen.getByRole('button', { name: 'End the connection…' }))
    vi.mocked(fetchHelping).mockResolvedValue(HELPING)
    fireEvent.click(screen.getByRole('button', { name: 'End the connection' }))
    expect(await screen.findByText(/Remove this computer there as well/)).toBeInTheDocument()
  })
})

it('explains a link that was opened in a browser', async () => {
  show('/devices#connect=ABCD-EFGH')
  expect(await screen.findByText(/This link connects a computer/)).toBeInTheDocument()
})

describe('the backup', () => {
  it('shows the last one and makes another', async () => {
    vi.mocked(backUpNow).mockResolvedValue({ ...BACKUP, running: true })
    show()
    expect(await screen.findByText('Up to date')).toBeInTheDocument()
    expect(screen.getByText(/accounts for 12,345 photos/)).toBeInTheDocument()
    expect(screen.getByText(/every night/)).toBeInTheDocument()
    vi.mocked(fetchBackup).mockResolvedValue({ ...BACKUP, running: true })
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }))
    expect(await screen.findByText('Running')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back up now' })).toBeDisabled()
  })

  it('says what is wrong', async () => {
    vi.mocked(fetchBackup).mockResolvedValue({
      ...BACKUP,
      same_disk: true,
      late: true,
      problem: 'There is too little free space on the drive for a backup.',
    })
    show()
    expect(await screen.findByText('Did not work')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/too little free space.*still there/)
    expect(await screen.findByText(/on the same disk as Arciva/)).toBeInTheDocument()
  })

  it('does not warn about one disk if the storage at home has a copy', async () => {
    vi.mocked(fetchBackup).mockResolvedValue({ ...BACKUP, same_disk: true })
    homeHas(NAS)
    show()
    expect(await screen.findByText(/NAS has a copy at home/)).toBeInTheDocument()
    expect(screen.queryByText(/on the same disk as Arciva/)).not.toBeInTheDocument()
  })

  it('is only for the owner', async () => {
    user.is_owner = false
    show()
    await screen.findByText('Phones and browsers')
    expect(fetchBackup).not.toHaveBeenCalled()
  })
})

describe('the storage at home', () => {
  it('is connected with a code, and only after somebody has compared the words', async () => {
    vi.mocked(createStorageCode).mockResolvedValue({
      code: 'ABCD-EFGH',
      expires_at: new Date(Date.now() + 600_000).toISOString(),
    })
    vi.mocked(confirmStorage).mockResolvedValue()
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a storage…' }))
    const own = await screen.findByLabelText(/password/i)
    fireEvent.change(own, { target: { value: 'secret' } })
    homeHas({ ...NAS, state: 'unconfirmed', words: 'one two three four five six' })
    fireEvent.click(screen.getByRole('button', { name: 'Show the code' }))
    expect(await screen.findByText(/--code ABCD-EFGH/)).toHaveTextContent(
      'arciva storage connect --server http://192.0.2.1:8000 --code ABCD-EFGH --folder /photos'
    )
    expect(createStorageCode).toHaveBeenCalledWith('secret', undefined)
    const words = await screen.findByText('one two three four five six', {}, { timeout: 7_000 })
    expect(words).toBeVisible()
    homeHas(NAS)
    fireEvent.click(screen.getByRole('button', { name: 'They are the same' }))
    await waitFor(() => expect(confirmStorage).toHaveBeenCalledWith('s1'))
    expect(await screen.findByText(/1,200 photos at home/)).toBeVisible()
  }, 15_000)

  it('is removed if the words differ', async () => {
    vi.mocked(removeStorage).mockResolvedValue()
    homeHas({ ...NAS, state: 'unconfirmed', words: 'one two three four five six' })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Compare the words' }))
    fireEvent.click(await screen.findByRole('button', { name: /They are different/ }))
    await waitFor(() => expect(removeStorage).toHaveBeenCalledWith('s1'))
    expect(confirmStorage).not.toHaveBeenCalled()
  })

  it('says what is wrong there', async () => {
    homeHas({
      ...NAS,
      state: 'away',
      must_agree: 900,
      last_backup_at: '2026-01-01T00:00:00Z',
      problems: [{ asset_id: 'a', name: 'IMG_1.JPG', problem: 'damaged' }],
    })
    show()
    expect(await screen.findByText(/900 photos were deleted/)).toBeVisible()
    expect(screen.getByText(/IMG_1.JPG \(damaged\)/)).toBeVisible()
    expect(screen.getByText(/New photos wait on this server/)).toBeVisible()
    expect(screen.getByText(/No new backup of this server/)).toBeVisible()
    vi.mocked(checkStorage).mockResolvedValue()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for NAS' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Check all files' }))
    await waitFor(() => expect(checkStorage).toHaveBeenCalledWith('s1'))
  })

  it('becomes the only place of the originals after a warning', async () => {
    vi.mocked(keepOnlyAtHome).mockResolvedValue({ only_at_home: true })
    homeHas(NAS)
    show()
    fireEvent.click(await screen.findByRole('switch', { name: /Keep originals only at home/ }))
    expect(keepOnlyAtHome).not.toHaveBeenCalled()
    expect(await screen.findByText(/then the only place of your originals/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Keep only at home' }))
    await waitFor(() => expect(vi.mocked(keepOnlyAtHome).mock.lastCall?.[0]).toBe(true))
  })
})
