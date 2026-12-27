import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiState } from '../../../shared/api/ai'
import { askAboutPhoneAi, endPhoneAiQuestion } from '../../phone/aiQuestion'
import PhoneAiQuestion from '../../phone/PhoneAiQuestion'
import { BACKUP_KEY } from '../../../shared/backup'
import AiSettings from '../AiSettings'

const mocks = vi.hoisted(() => ({ user: 'anna' }))
vi.mock('../SearchSettings', () => ({ default: () => null }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: mocks.user } }) }))

let features: string[]
let state: Partial<AiState>
let findsDocuments: boolean
let refuses: boolean
let sent: [string, unknown][]
let unknown: number

beforeEach(() => {
  localStorage.clear()
  mocks.user = 'anna'
  features = ['phone-ai']
  findsDocuments = true
  refuses = false
  sent = []
  unknown = 0
  state = {
    program: 'Claude Code',
    company: 'Anthropic',
    installed: true,
    signed_in: true,
    enabled: true,
    new: 0,
    waiting: 0,
    done: 5,
    failed: 0,
    unexplained: 0,
    phone: 'no',
  }
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const { pathname } = new URL(input, 'http://localhost')
    if (pathname === '/v1/features') return Response.json({ features })
    if (pathname === '/v1/assets/kinds')
      return Response.json({ unsorted: 0, finds_documents: findsDocuments })
    if (pathname === '/v1/assets/sort-out')
      return Response.json({ unknown: { photos: unknown, bytes: 1 } })
    if (init?.method && init.method !== 'GET') {
      const body = init.body ? JSON.parse(String(init.body)) : null
      sent.push([`${init.method} ${pathname}`, body])
      if (refuses) return Response.json({ detail: 'Not now.' }, { status: 503 })
      // What is allowed now counts as from before.
      state = {
        ...state,
        phone: body.consent,
        phone_answered: true,
        new: body.consent === 'no' ? 0 : 7,
      }
    }
    return pathname.startsWith('/v1/ai')
      ? Response.json(state)
      : new Response('{}', { status: 404 })
  })
})
afterEach(() => {
  endPhoneAiQuestion()
  vi.unstubAllGlobals()
})

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
const show = (node: React.ReactNode, client = newClient()) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>
  )
const choice = (name: RegExp) => screen.findByRole('radio', { name })

it('allows phone photos only when it is saved, and offers those from before', async () => {
  show(<AiSettings />)
  expect(await choice(/^No/)).toBeChecked()
  expect(screen.getByRole('group', { name: /photos of your phone/ })).toBeInTheDocument()
  expect(screen.getByText(/is then sent to Anthropic/)).toBeInTheDocument()
  fireEvent.click(await choice(/^Yes, without/))
  expect(sent).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/^New photos of the phone are analyzed/)).toHaveTextContent(
    'only sent if you choose'
  )
  expect(screen.getByRole('button', { name: 'Analyze 7 photos from before' })).toBeEnabled()
  // Nothing was sent to the AI by itself.
  expect(sent).toEqual([['PUT /v1/ai/phone', { consent: 'photos', account: 'anna' }]])
})

it('sends no more photos as soon as less is chosen', async () => {
  state.phone = 'yes'
  show(<AiSettings />)
  fireEvent.click(await choice(/^No/))
  expect(await screen.findByText('Saved')).toBeInTheDocument()
  expect(sent).toEqual([['PUT /v1/ai/phone', { consent: 'no', account: 'anna' }]])
  // To allow it again needs the button.
  fireEvent.click(await choice(/^Yes, without/))
  expect(await screen.findByRole('button', { name: 'Save' })).toBeEnabled()
  expect(sent).toHaveLength(1)
})

it('can be taken back while the answer before is still on its way', async () => {
  show(<AiSettings />)
  fireEvent.click(await choice(/^Yes, all/))
  let answer = () => {}
  const known = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (init?.method === 'PUT' && String(init.body).includes('yes'))
      await new Promise<void>((done) => (answer = done))
    return known(input, init)
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('button', { name: 'Saving…' })
  fireEvent.click(await choice(/^No/))
  await act(async () => answer())
  expect(await screen.findByText('Saved')).toBeInTheDocument()
  expect(sent.map(([, body]) => (body as { consent: string }).consent)).toEqual(['yes', 'no'])
  expect(await choice(/^No/)).toBeChecked()
})

it.each(['an error', 'no connection'])(
  'does not claim to have taken it back after %s',
  async (what) => {
    state.phone = 'yes'
    show(<AiSettings />)
    await choice(/^No/)
    refuses = true
    const known = globalThis.fetch
    if (what === 'no connection')
      vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
        if (init?.method === 'PUT') throw new TypeError('Failed to fetch')
        return known(input, init)
      })
    fireEvent.click(await choice(/^No/))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing has changed')
    expect(await choice(/^Yes, all/)).toBeChecked()
    expect(screen.queryByText('Saved')).toBeNull()
    // The next attempt works.
    refuses = false
    vi.stubGlobal('fetch', known)
    fireEvent.click(await choice(/^No/))
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(await choice(/^No/)).toBeChecked()
  }
)

it('shows what counts if only the answer got lost', async () => {
  state.phone = 'yes'
  show(<AiSettings />)
  await choice(/^No/)
  const known = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const answer = await known(input, init)
    if (init?.method === 'PUT') throw new TypeError('Failed to fetch')
    return answer
  })
  fireEvent.click(await choice(/^No/))
  await waitFor(() => expect(state.phone).toBe('no'))
  await waitFor(() => expect(screen.getByRole('radio', { name: /^No/ })).toBeChecked())
  expect(await screen.findByText('Saved')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('changes nothing if the settings are only closed', async () => {
  state.phone = 'photos'
  const page = show(<AiSettings />)
  expect(await choice(/^Yes, without/)).toBeChecked()
  page.unmount()
  // A choice of more that was not saved counts for nothing either.
  const again = show(<AiSettings />)
  fireEvent.click(await choice(/^Yes, all/))
  again.unmount()
  expect(sent).toEqual([])
})

it('does not show a late answer to the account that has logged in meanwhile', async () => {
  const client = newClient()
  const before = show(<AiSettings />, client)
  fireEvent.click(await choice(/^Yes, all/))
  let answer = () => {}
  const known = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      await new Promise<void>((done) => (answer = done))
      return Response.json({ ...state, phone: 'yes' })
    }
    return known(input, init)
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('button', { name: 'Saving…' })
  before.unmount()
  client.clear()
  mocks.user = 'ben'
  show(<AiSettings />, client)
  expect(await choice(/^No/)).toBeChecked()
  await act(async () => {
    answer()
    await new Promise((done) => setTimeout(done, 50))
  })
  expect(await choice(/^No/)).toBeChecked()
})

it('says when documents cannot be left out yet', async () => {
  findsDocuments = false
  show(<AiSettings />)
  fireEvent.click(await choice(/^Yes, without/))
  expect(await screen.findByText(/cannot recognize documents yet/)).toBeInTheDocument()
  fireEvent.click(await choice(/^Yes, all/))
  expect(screen.queryByText(/cannot recognize documents yet/)).toBeNull()
})

it('keeps the choice if the server refuses it', async () => {
  refuses = true
  show(<AiSettings />)
  fireEvent.click(await choice(/^Yes, all/))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Not now.')
  expect(await choice(/^Yes, all/)).toBeChecked()
})

it('has no choice with an older server, or while the AI is off', async () => {
  features = []
  delete state.phone
  const { unmount } = show(<AiSettings />)
  await screen.findByRole('button', { name: 'Turn off AI' })
  expect(screen.queryByRole('radio')).toBeNull()
  unmount()
  features = ['phone-ai']
  state.enabled = false
  show(<AiSettings />)
  await screen.findByRole('button', { name: 'Turn on AI' })
  expect(screen.queryByRole('radio')).toBeNull()
})

it('asks each account once, and a closed question means no', async () => {
  const first = show(<PhoneAiQuestion />)
  expect(screen.queryByRole('dialog')).toBeNull()
  act(askAboutPhoneAi)
  expect(await choice(/^No/)).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  // The server knows it too, so that another phone does not ask again.
  await waitFor(() =>
    expect(sent).toEqual([['PUT /v1/ai/phone', { consent: 'no', account: 'anna' }]])
  )
  first.unmount()

  // The same account is not asked again, another one is.
  askAboutPhoneAi()
  const again = show(<PhoneAiQuestion />)
  await new Promise((done) => setTimeout(done, 50))
  expect(screen.queryByRole('dialog')).toBeNull()
  again.unmount()
  mocks.user = 'ben'
  state = { ...state, phone_answered: false }
  show(<PhoneAiQuestion />)
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
})

it('sets what was answered, and stays open if that fails', async () => {
  askAboutPhoneAi()
  show(<PhoneAiQuestion />)
  fireEvent.click(await choice(/^Yes, without/))
  refuses = true
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Not now.')
  refuses = false
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(sent.at(-1)).toEqual(['PUT /v1/ai/phone', { consent: 'photos', account: 'anna' }])
})

it.each([
  ['the server is older', () => (features = [])],
  ['the AI is off', () => (state.enabled = false)],
  ['it is allowed already', () => (state.phone = 'photos')],
])('does not ask if %s', async (_, change) => {
  change()
  askAboutPhoneAi()
  show(<PhoneAiQuestion />)
  await new Promise((done) => setTimeout(done, 50))
  expect(screen.queryByRole('dialog')).toBeNull()
})

/** The server gets each answer, but its own answers get lost while `lost` says so. */
const loseAnswers = () => {
  const line = { lost: true }
  const known = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const answer = await known(input, init)
    if (init?.method === 'PUT' && line.lost) throw new TypeError('Failed to fetch')
    return answer
  })
  return line
}
const sayYesAndLoseTheAnswer = async () => {
  askAboutPhoneAi()
  const page = show(<PhoneAiQuestion />)
  fireEvent.click(await choice(/^Yes, all/))
  const line = loseAnswers()
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  await screen.findByRole('alert')
  expect(state.phone).toBe('yes')
  return { page, line }
}

it.each([
  ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
  [
    'No and Done',
    () => {
      fireEvent.click(screen.getByRole('radio', { name: /^No/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    },
  ],
])('takes a yes back whose answer got lost, with %s', async (_, close) => {
  const { line } = await sayYesAndLoseTheAnswer()
  // It stays open until the server has the answer.
  const known = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (init?.method === 'PUT') throw new TypeError('Failed to fetch')
    return known(input, init)
  })
  close()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled())
  expect(screen.getByRole('alert')).toHaveTextContent('may be allowed')
  expect(state.phone).toBe('yes')
  line.lost = false
  vi.stubGlobal('fetch', known)
  close()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(state.phone).toBe('no')
})

it('stays open while the server says yes and the user has seen only an error', async () => {
  askAboutPhoneAi()
  const client = newClient()
  show(<PhoneAiQuestion />, client)
  fireEvent.click(await choice(/^Yes, all/))
  loseAnswers()
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  await screen.findByRole('alert')
  await act(() => client.invalidateQueries({ queryKey: ['ai'] }))
  expect(client.getQueryData<AiState>(['ai'])?.phone).toBe('yes')
  await new Promise((done) => setTimeout(done, 50))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('sends the no at the next start if the app was closed after the error', async () => {
  const { page, line } = await sayYesAndLoseTheAnswer()
  page.unmount()
  endPhoneAiQuestion()
  line.lost = false
  show(<PhoneAiQuestion />)
  await waitFor(() => expect(state.phone).toBe('no'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(sent.at(-1)).toEqual(['PUT /v1/ai/phone', { consent: 'no', account: 'anna' }])
})

it('does not undo a newer answer of the settings at the next start', async () => {
  const { page, line } = await sayYesAndLoseTheAnswer()
  page.unmount()
  endPhoneAiQuestion()
  line.lost = false
  const settings = show(<AiSettings />)
  // Less than what the server has by now, so it counts without the button.
  fireEvent.click(await choice(/^Yes, without/))
  await waitFor(() => expect(state.phone).toBe('photos'))
  settings.unmount()
  show(<PhoneAiQuestion />)
  await new Promise((done) => setTimeout(done, 50))
  expect(state.phone).toBe('photos')
})

describe('after an update, with a rule from before', () => {
  let backup: object
  const start = () => {
    const client = newClient()
    client.setQueryDefaults(BACKUP_KEY, { staleTime: Infinity })
    client.setQueryData(BACKUP_KEY, backup)
    return show(<PhoneAiQuestion />, client)
  }
  beforeEach(() => {
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      plugins: ['ArcivaBackup'],
      nativePromise: async () => backup,
    })
    state.phone_answered = false
    backup = { enabled: true, account: 'anna', permitted: true, rules: [{ id: 'one' }] }
  })

  it('asks once, and closing it means no', async () => {
    const first = start()
    expect(await screen.findByRole('dialog')).toHaveTextContent('The backup works in any case.')
    expect(await choice(/^No/)).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(state.phone_answered).toBe(true))
    expect(state.phone).toBe('no')
    first.unmount()
    // Also on another phone, which only has the answer of the server.
    localStorage.clear()
    start()
    await new Promise((done) => setTimeout(done, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    ['the AI is off', () => (state.enabled = false)],
    ['the server does not say whether it was answered', () => delete state.phone_answered],
    ['it was answered in the settings', () => (state.phone_answered = true)],
    ['there is no rule', () => (backup = { ...backup, rules: [] })],
    ['the backup is of somebody else', () => (backup = { ...backup, account: 'ben' })],
  ])('does not ask if %s', async (_, change) => {
    change()
    start()
    await new Promise((done) => setTimeout(done, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('shows the way to photos of unknown origin, also without an app', async () => {
  unknown = 12
  const page = show(<AiSettings />)
  expect(await screen.findByText(/not known whether 12 photos are from your phone/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Sort out phone photos' })).toHaveAttribute(
    'href',
    '/sort-out'
  )
  page.unmount()
  unknown = 0
  show(<AiSettings />)
  await choice(/^No/)
  await new Promise((done) => setTimeout(done, 50))
  expect(screen.queryByText(/not known whether/)).toBeNull()
})
