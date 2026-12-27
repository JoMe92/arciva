import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AiState } from '../../../shared/api/ai'
import { askAboutPhoneAi, endPhoneAiQuestion } from '../../phone/aiQuestion'
import PhoneAiQuestion from '../../phone/PhoneAiQuestion'
import AiSettings from '../AiSettings'

const mocks = vi.hoisted(() => ({ user: 'anna' }))
vi.mock('../SearchSettings', () => ({ default: () => null }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: mocks.user } }) }))

let features: string[]
let state: Partial<AiState>
let findsDocuments: boolean
let refuses: boolean
let sent: [string, unknown][]

beforeEach(() => {
  localStorage.clear()
  mocks.user = 'anna'
  features = ['phone-ai']
  findsDocuments = true
  refuses = false
  sent = []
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
    if (init?.method && init.method !== 'GET') {
      const body = init.body ? JSON.parse(String(init.body)) : null
      sent.push([`${init.method} ${pathname}`, body])
      if (refuses) return Response.json({ detail: 'Not now.' }, { status: 503 })
      // What is allowed now counts as from before.
      state = { ...state, phone: body.consent, new: body.consent === 'no' ? 0 : 7 }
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
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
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
  expect(sent).toEqual([])
  first.unmount()

  // The same account is not asked again, another one is.
  askAboutPhoneAi()
  const again = show(<PhoneAiQuestion />)
  await new Promise((done) => setTimeout(done, 50))
  expect(screen.queryByRole('dialog')).toBeNull()
  again.unmount()
  mocks.user = 'ben'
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
