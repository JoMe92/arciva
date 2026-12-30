import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import ThisPhone from '../ThisPhone'
import { askAboutPhoneAi } from '../../features/phone/aiQuestion'
import { BACKUP_KEY, type BackupRule, type BackupStatus } from '../../shared/backup'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

vi.mock('../../features/phone/aiQuestion', () => ({ askAboutPhoneAi: vi.fn() }))

const app = window as Window & { Capacitor?: unknown }
let status: BackupStatus
let calls: [method: string, options: Record<string, unknown>][]

const rule = (change: Partial<BackupRule> = {}): BackupRule => ({
  id: 'r1',
  albums: ['1'],
  project: 'p1',
  title: 'Everyday',
  mobileData: false,
  from: null,
  photos: 10,
  done: 7,
  waiting: 3,
  waitingBytes: 3_000_000,
  failed: [],
  leftOut: 0,
  lastAt: 0,
  waitsFor: null,
  projectGone: false,
  ...change,
})

beforeEach(() => {
  calls = []
  status = {
    enabled: true,
    account: 'user',
    mobileData: false,
    permitted: true,
    completedAt: 0,
    albums: [
      { id: '1', name: 'Camera', photos: 10, chosen: true, rule: 'r1' },
      { id: '2', name: 'Screenshots', photos: 3, chosen: false },
    ],
    rules: [rule()],
  }
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (plugin: string, method: string, options: Record<string, unknown>) => {
      if (plugin !== 'ArcivaBackup') return {}
      calls.push([method, options])
      return method === 'saveRule' ? { id: options.id ?? 'r2' } : status
    },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('/v1/projects')
        ? Response.json([
            { id: 'p1', title: 'Everyday' },
            { id: 'p2', title: 'Alps' },
          ])
        : new Response('{}', { status: 404 })
    )
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  delete app.Capacitor
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const show = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ThisPhone />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
const saved = () => calls.find(([method]) => method === 'saveRule')?.[1]

it('says why each rule waits, what failed and what nobody covers', async () => {
  status.rules = [
    rule({ waitsFor: 'wifi', leftOut: 4 }),
    rule({
      id: 'r2',
      albums: ['2'],
      project: 'p2',
      title: 'Alps',
      projectGone: true,
      waitsFor: 'something-new',
      failed: [{ name: 'film.mp4', reason: 'Not a film.' }],
    }),
  ]
  status.uncovered = 5
  status.tooLarge = [{ name: 'long.mp4', size: 9e9 }]
  show()
  const first = within(await screen.findByRole('region', { name: 'Everyday' }))
  expect(first.getByText(/^Waits for Wi-Fi: 3 photos/)).toBeInTheDocument()
  expect(first.getByText(/^4 photos left out/)).toBeInTheDocument()
  const second = within(screen.getByRole('region', { name: 'Alps' }))
  expect(second.getByText(/^Waits: 3 photos/)).toBeInTheDocument()
  expect(second.getByText(/project of this rule was deleted/)).toBeInTheDocument()
  const failed = second.getByText('film.mp4: Not a film.')
  expect(failed.closest('details')).not.toHaveClass('border')
  fireEvent.click(second.getByText(/could not be backed up/))
  expect(failed).toBeVisible()
  expect(screen.getByText(/^5 photos on this phone belong to no rule/)).toBeInTheDocument()
  const tooLarge = screen.getByText(/larger than the server accepts/).closest('details')!
  expect(tooLarge).toHaveClass('border')
  expect(tooLarge.open).toBe(false)
})

it.each([
  ['no-internet', /^Waits for Wi-Fi with internet: 3/, /The backup begins when it does/],
  ['unknown-server', /^Waits for Wi-Fi with internet: 3/, /Update Arciva on your server/],
  ['wifi-not-used', /^Waits, as Android does not use this Wi-Fi: 3/, /choose to stay connected/],
])('says what to do in a Wi-Fi without internet: %s', async (waitsFor, reason, hint) => {
  status.rules = [rule({ waitsFor })]
  show()
  const card = within(await screen.findByRole('region', { name: 'Everyday' }))
  expect(card.getByText(reason)).toBeInTheDocument()
  expect(card.getByText(hint)).toBeInTheDocument()
})

it('says nothing about the Wi-Fi if another reason counts', async () => {
  status.rules = [rule({ waitsFor: 'wifi' })]
  show()
  await screen.findByRole('region', { name: 'Everyday' })
  expect(screen.queryByText(/Android finds no internet/)).not.toBeInTheDocument()
})

it('makes a rule with a new project, only for photos from today', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }))
  const dialog = within(await screen.findByRole('dialog'))
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
  expect(dialog.getByRole('alert')).toHaveTextContent('at least one album')
  fireEvent.click(dialog.getByLabelText(/Screenshots/))
  fireEvent.change(dialog.getByLabelText('Project'), { target: { value: 'new' } })
  fireEvent.change(dialog.getByLabelText('Name of the project'), { target: { value: 'Notes ' } })
  fireEvent.click(dialog.getByLabelText('Only new photos from today'))
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(saved()).toMatchObject({ albums: ['2'], title: 'Notes', projectExists: false })
  expect(saved()?.project).toMatch(/^[0-9a-f-]{36}$/)
  expect(saved()?.from).toBe(new Date().setHours(0, 0, 0, 0))
})

it('keeps what the user did not change, and says that an album moves', async () => {
  status.rules = [
    rule({ from: 1_700_000_000_000 }),
    rule({ id: 'r2', albums: ['2'], project: null, title: null }),
  ]
  status.albums![1].rule = 'r2'
  show()
  const first = within(await screen.findByRole('region', { name: 'Everyday' }))
  fireEvent.click(first.getByRole('button', { name: 'Change' }))
  const dialog = within(await screen.findByRole('dialog'))
  fireEvent.click(dialog.getByLabelText(/Screenshots/))
  expect(dialog.getByText('Moves here from “Only back up”')).toBeInTheDocument()
  fireEvent.click(dialog.getByLabelText('Also with mobile data'))
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(saved()).toEqual({
      id: 'r1',
      albums: ['1', '2'],
      project: 'p1',
      title: 'Everyday',
      projectExists: true,
      mobileData: true,
      from: 1_700_000_000_000,
    })
  )
})

it('starts rules of another server only when the user confirms them', async () => {
  status.enabled = false
  status.rules = [rule({ waitsFor: 'not-connected' })]
  show()
  fireEvent.click(await screen.findByRole('switch'))
  await waitFor(() => expect(calls.map(([method]) => method)).toContain('confirmRules'))
  expect(calls.map(([method]) => method)).not.toContain('change')
})

it('shows the simple backup of an app without rules', async () => {
  delete status.rules
  show()
  expect(await screen.findByLabelText(/Camera/)).toBeChecked()
  expect(screen.queryByRole('button', { name: 'Add rule' })).toBeNull()
})

it('says in a browser that only the app has it', () => {
  delete app.Capacitor
  show()
  expect(screen.getByText('Only in the app')).toBeInTheDocument()
})

it('asks for the photos first, so that a new phone can choose its albums', async () => {
  const allowed: BackupStatus = {
    ...status,
    rules: [],
    albums: [
      { id: '1', name: 'Camera', photos: 10, chosen: true },
      { id: '2', name: 'Alps', photos: 3, chosen: false },
    ],
  }
  status = { enabled: false, mobileData: false, permitted: false, completedAt: 0, rules: [] }
  const answer = (app.Capacitor as { nativePromise: (...args: unknown[]) => unknown }).nativePromise
  Object.assign(app.Capacitor as object, {
    nativePromise: (plugin: string, method: string, options: object) => {
      if (method === 'allow') status = allowed
      return answer(plugin, method, options)
    },
  })
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Set up the backup' }))
  expect(await screen.findByRole('checkbox', { name: /Camera/ })).toBeChecked()
  fireEvent.click(screen.getByRole('checkbox', { name: /Alps/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saved()).toMatchObject({ albums: ['1', '2'] }))
})

it('says what to do if the user does not allow the photos', async () => {
  status = { enabled: false, mobileData: false, permitted: false, completedAt: 0, rules: [] }
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Set up the backup' }))
  // Both server and local editions can be installed on the same phone.
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Arciva may not see all photos')
  expect(alert).toHaveTextContent('this app’s icon')
  expect(alert).toHaveTextContent('App info')
  expect(alert).toHaveTextContent('Photos and videos')
})

it('starts the first backup of a new rule as a transfer of its own', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Screenshots/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(calls).toContainEqual(['run', { rule: 'r2' }]))
})

it('leads to sorting out, if the server can do it and has photos of a phone', async () => {
  const answer = vi.mocked(fetch).getMockImplementation()!
  let features = ['phone-ai']
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input)
    if (url.endsWith('/v1/features')) return Response.json({ features })
    if (url.endsWith('/v1/assets/sort-out'))
      return Response.json({
        everything: { photos: 40, bytes: 2 ** 30 },
        suggested: { photos: 6, bytes: 1 },
      })
    return answer(input, init)
  })
  const { unmount } = show()
  const card = await screen.findByRole('region', { name: 'Sort out phone photos' })
  expect(card).toHaveTextContent('40 photos from your phone in Arciva, 1 GB.')
  expect(card).toHaveTextContent('The AI suggests to delete 6 photos.')
  expect(within(card).getByRole('link')).toHaveAttribute('href', '/sort-out')
  unmount()
  features = []
  show()
  await screen.findByRole('region', { name: 'Everyday' })
  expect(screen.queryByRole('region', { name: 'Sort out phone photos' })).toBeNull()
})

it('asks about the AI after the first rule only', async () => {
  vi.mocked(askAboutPhoneAi).mockClear()
  const { unmount } = show()
  const add = async (button: string) => {
    fireEvent.click(await screen.findByRole('button', { name: button }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.click(dialog.getByLabelText(/Screenshots/))
    fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }
  await add('Add rule')
  expect(askAboutPhoneAi).not.toHaveBeenCalled()
  unmount()
  status.rules = []
  show()
  await add('Set up the backup')
  expect(askAboutPhoneAi).toHaveBeenCalledOnce()
})

it('closes the dialog of a rule without waiting for the count of its photos', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }))
  // The gallery is large: from now on, the state does not come.
  const answer = (app.Capacitor as { nativePromise: (...args: unknown[]) => unknown }).nativePromise
  Object.assign(app.Capacitor as object, {
    nativePromise: (plugin: string, method: string, options: { brief?: boolean }) =>
      method === 'saveRule' || options.brief
        ? answer(plugin, method, options)
        : new Promise(() => {}),
  })
  fireEvent.click(screen.getByRole('checkbox', { name: /Camera/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Screenshots/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  // It is there at once, and the other rule has lost its album.
  expect(screen.getByRole('region', { name: 'Only back up' })).toHaveTextContent(
    'Camera, Screenshots'
  )
  expect(screen.getByRole('region', { name: 'Everyday' })).toHaveTextContent('No album')
})

it('ends the dialog of the first rule, also if the list has the rule before the answer', async () => {
  vi.mocked(askAboutPhoneAi).mockClear()
  status.rules = []
  const client = new QueryClient()
  show(client)
  fireEvent.click(await screen.findByRole('button', { name: 'Set up the backup' }))
  const answer = (app.Capacitor as { nativePromise: (...args: unknown[]) => unknown }).nativePromise
  let finish = () => {}
  Object.assign(app.Capacitor as object, {
    nativePromise: async (plugin: string, method: string, options: object) => {
      if (method === 'saveRule') await new Promise<void>((resolve) => (finish = resolve))
      return answer(plugin, method, options)
    },
  })
  fireEvent.click(screen.getByRole('checkbox', { name: /Screenshots/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  // The page asks again and again, and the app has saved the rule already.
  status = { ...status, rules: [rule()] }
  await act(() => client.refetchQueries({ queryKey: BACKUP_KEY }))
  expect(await screen.findByRole('region', { name: 'Everyday' })).toBeInTheDocument()
  finish()
  await waitFor(() => expect(askAboutPhoneAi).toHaveBeenCalledOnce())
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

const anotherAccount = () => {
  // What the app says while somebody else backs up this phone.
  status = {
    ...status,
    enabled: false,
    account: null,
    othersBackup: true,
    rules: [rule({ project: null, title: null, done: 0, waiting: 10, waitsFor: 'not-connected' })],
  }
}

it('offers the albums of another account without its projects', async () => {
  anotherAccount()
  show()
  expect(await screen.findByText(/^Another account backs up this phone/)).toBeInTheDocument()
  expect(screen.getByRole('switch')).not.toBeChecked()
  expect(screen.queryByText(/Everyday/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Add rule' }))
  const dialog = within(await screen.findByRole('dialog'))
  fireEvent.click(dialog.getByLabelText(/Camera/))
  expect(dialog.getByText('Moves here from “Only back up”')).toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('switch'))
  await waitFor(() => expect(calls.map(([method]) => method)).toContain('confirmRules'))
})

it.each([undefined, 'somebody-else'])(
  'shows no rules if an app does not say that they are of this account (%s)',
  async (account) => {
    status.account = account
    status.done = 7
    status.failed = [{ name: 'private.mp4', reason: 'Not a film.' }]
    show()
    expect(
      await screen.findByText(account ? /^Another account backs up/ : /^Update the app/)
    ).toBeInTheDocument()
    expect(screen.queryByText(/Everyday|private/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Free up space' })).toBeNull()
  }
)

it('takes the first account back to its own rules', async () => {
  anotherAccount()
  // The app has kept them, and waits for the switch.
  status.othersBackup = false
  status.rules = [rule({ waitsFor: 'not-connected' })]
  show()
  expect(await screen.findByRole('region', { name: 'Everyday' })).toBeInTheDocument()
  expect(screen.getByText(/^The rules wait/)).toBeInTheDocument()
})
