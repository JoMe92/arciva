import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiState } from '../../../shared/api/ai'
import AiSettings from '../AiSettings'
import AnalysisPaused from '../AnalysisPaused'
import { resetSentence } from '../limitReset'
import { AI_KEY } from '../useAi'

// It has its own tests and its own requests.
vi.mock('../SearchSettings', () => ({ default: () => null }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'anna' } }) }))

const SIGNED_OUT: AiState = {
  program: 'Claude Code',
  company: 'Anthropic',
  search_service: null,
  can_search: true,
  searches_by_itself: false,
  installed: true,
  signed_in: false,
  sign_in_command: 'claude auth login',
  enabled: false,
  problem: null,
  resets_at: null,
  new: 3,
  waiting: 0,
  done: 0,
  failed: 0,
  unexplained: 0,
}
const ON = { ...SIGNED_OUT, signed_in: true, enabled: true }

const CODEX: AiState = {
  ...SIGNED_OUT,
  program_id: 'codex',
  program: 'Codex',
  company: 'OpenAI',
  sign_in_command: 'codex login',
  programs: [
    { id: 'claude', name: 'Claude Code', company: 'Anthropic', installed: false },
    { id: 'codex', name: 'Codex', company: 'OpenAI', installed: true },
  ],
}

function show(node: React.ReactNode, state: AiState, features: string[] = []) {
  const client = new QueryClient()
  client.setQueryData(AI_KEY, state)
  client.setQueryData(['server-features'], features)
  const calls: [string, unknown][] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method) calls.push([`${init.method} ${url}`, init.body && JSON.parse(`${init.body}`)])
    if (url.endsWith('/v1/ai/program')) return Response.json(CODEX)
    return Response.json(init?.method === 'POST' ? { ...ON, new: 0, waiting: 3 } : ON)
  })
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
  return { client, calls }
}

describe('AI', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows how to sign in until that is done', async () => {
    const { client } = show(<AiSettings />, SIGNED_OUT)
    expect(screen.getByText('claude auth login')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Turn on AI' })).toBeNull()
    client.setQueryData(AI_KEY, { ...SIGNED_OUT, signed_in: true })
    expect(await screen.findByRole('button', { name: 'Turn on AI' })).toBeTruthy()
    // A button, because it takes a sign-in, with the state beside it.
    expect(screen.getByText('Off').className).toContain('state-sign')
    expect(screen.getByText(/sent to Anthropic/)).toBeTruthy()
  })

  it('can choose Codex even when the default is missing, then waits for sign-in', async () => {
    const { client, calls } = show(<AiSettings />, {
      ...SIGNED_OUT,
      program_id: 'claude',
      installed: false,
      programs: CODEX.programs,
    })
    expect(screen.getByRole('radio', { name: /Claude Code/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: /Codex.*OpenAI/ }))
    expect(await screen.findByText('codex login')).toBeTruthy()
    expect(calls[0][0]).toMatch(/^PUT .*\/v1\/ai\/program$/)
    expect(calls[0][1]).toEqual({ program: 'codex', account: 'anna' })
    expect(screen.queryByRole('button', { name: 'Turn on AI' })).toBeNull()
    client.setQueryData(AI_KEY, { ...CODEX, signed_in: true, search_company: 'Anthropic' })
    expect(await screen.findByText(/also go to Anthropic/)).toBeTruthy()
    expect(await screen.findByText(/sent to OpenAI/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Turn on AI' }))
    await waitFor(() =>
      expect(calls[1][1]).toEqual({ enabled: true, account: 'anna', program: 'codex' })
    )
  })

  it('starts a device sign-in only on request, and keeps activation separate', async () => {
    const { client } = show(<AiSettings />, CODEX, ['codex-sign-in'])
    let signedIn = false
    const changes: string[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method) changes.push(init.method)
      if (url.endsWith('/codex/sign-in')) {
        expect(JSON.parse(String(init?.body))).toEqual({ account: 'anna' })
        return Response.json({ id: 'attempt', code: 'ABCD-12345' })
      }
      if (url.endsWith('/codex/sign-in/attempt')) return Response.json(!signedIn)
      return Response.json({ ...CODEX, signed_in: signedIn })
    })
    const signIn = await screen.findByRole('button', { name: 'Sign in with ChatGPT' })
    expect(changes).toEqual([])
    expect(screen.queryByText('codex login')).toBeNull()
    fireEvent.click(signIn)
    expect(await screen.findByText('ABCD-12345')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open OpenAI sign-in' })).toHaveAttribute(
      'href',
      'https://auth.openai.com/codex/device'
    )
    expect(screen.queryByRole('button', { name: 'Turn on AI' })).toBeNull()
    signedIn = true
    await client.invalidateQueries({ queryKey: ['codex-sign-in'] })
    expect(await screen.findByRole('button', { name: 'Turn on AI' })).toBeEnabled()
    expect(screen.queryByText('ABCD-12345')).toBeNull()
    expect(changes).toEqual(['POST'])
  })

  it('retries the status check without requesting another device code', async () => {
    show(<AiSettings />, CODEX, ['codex-sign-in'])
    let starts = 0
    let checks = 0
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        starts++
        return Response.json({ id: 'attempt', code: 'ABCD-12345' })
      }
      if (url.endsWith('/attempt')) {
        checks++
        return checks === 1 ? new Response(null, { status: 502 }) : Response.json(true)
      }
      return Response.json(CODEX)
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with ChatGPT' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not check your sign-in.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText('Waiting for your sign-in…')
    expect(screen.getByText('ABCD-12345')).toBeTruthy()
    expect(starts).toBe(1)
    expect(checks).toBe(2)
  })

  it('can retry a failed sign-in, cancel just this code and use the command', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    show(<AiSettings />, CODEX, ['codex-sign-in'])
    const changes: string[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method) changes.push(init.method + ' ' + new URL(url).pathname)
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      if (init?.method === 'POST') {
        return changes.length === 1
          ? Response.json({ detail: 'Could not start.' }, { status: 502 })
          : Response.json({ id: 'second', code: 'ABCD-12345' })
      }
      return Response.json(url.endsWith('/second') ? true : CODEX)
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with ChatGPT' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy code' }))
    expect(window.getSelection()?.toString()).toBe('ABCD-12345')
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel sign-in' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use a terminal' }))
    expect(screen.queryByText('ABCD-12345')).toBeNull()
    expect(screen.getByText('codex login')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Copy command' }))
    expect(window.getSelection()?.toString()).toBe('codex login')
    expect(changes).toEqual([
      'POST /v1/ai/codex/sign-in',
      'POST /v1/ai/codex/sign-in',
      'DELETE /v1/ai/codex/sign-in/second',
    ])
  })

  it('still allows switching off if the active program disappears', () => {
    show(<AiSettings />, { ...CODEX, enabled: true, installed: false })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByRole('button', { name: 'Turn off AI' })).toBeEnabled()
  })

  it('is switched on, and then does older photos too', async () => {
    const { calls } = show(<AiSettings />, { ...SIGNED_OUT, signed_in: true })
    fireEvent.click(screen.getByRole('button', { name: 'Turn on AI' }))
    const analyze = await screen.findByRole('button', { name: 'Analyze 3 photos from before' })
    expect(analyze).toHaveAccessibleDescription(/Anthropic through Claude Code/)
    expect(calls).toHaveLength(1)
    fireEvent.click(analyze)
    expect(await screen.findByText('0 of 3 photos analyzed')).toBeTruthy()
    expect(screen.queryByText(/no reliable estimate/)).toBeNull()
    expect(calls[0][0]).toMatch(/^PUT .*\/v1\/ai$/)
    expect(calls[0][1]).toEqual({ enabled: true, account: 'anna' })
    expect(calls[1][0]).toMatch(/^POST .*\/v1\/ai\/photos$/)
  })

  it('explains time and plan use before analyzing older photos, including retries', () => {
    const { calls } = show(<AiSettings />, {
      ...CODEX,
      enabled: true,
      signed_in: true,
      search_company: 'Anthropic',
      new: 1199,
      failed: 1,
      waiting: 2,
      done: 5,
    })
    const analyze = screen.getByRole('button', { name: 'Analyze 1,200 photos from before' })
    expect(screen.getByText(/no reliable estimate for time or usage/)).toBeVisible()
    expect(analyze).toHaveAccessibleDescription(/smaller copies to OpenAI through Codex/)
    expect(analyze).toHaveAccessibleDescription(/counts towards your plan.*no reliable estimate/)
    expect(analyze).toHaveAccessibleDescription(/limit.*pauses and resumes automatically/)
    expect(calls).toEqual([])
  })

  it('loads the lists again when it is switched, as they have its suggestions', async () => {
    const { client } = show(<AiSettings />, ON)
    const lists = [
      ['imagehub-assets', 'all'],
      ['ai-suggestions', 'project'],
    ]
    lists.forEach((key) => client.setQueryData(key, {}))
    fireEvent.click(screen.getByRole('button', { name: 'Turn off AI' }))
    await waitFor(() =>
      lists.forEach((key) => expect(client.getQueryState(key)?.isInvalidated).toBe(true))
    )
  })

  it('tells why photos wait', () => {
    show(<AiSettings />, { ...ON, waiting: 2, done: 1, problem: 'The limit is reached.' })
    expect(screen.getByText('1 of 3 photos analyzed')).toBeTruthy()
    expect(
      screen.getByText('The limit is reached. Photos wait and continue by themselves.')
    ).toBeTruthy()
  })

  it('tells in the library why photos wait', () => {
    const problem = 'The weekly limit is reached.'
    show(<AnalysisPaused />, { ...ON, waiting: 2, problem, resets_at: '2099-01-02T12:00:00Z' })
    expect(screen.getByRole('status').textContent).toMatch(
      /^2 photos wait for the AI\. The weekly limit is reached\. It ends on Friday, January 2, at /
    )
    expect(screen.getByRole('button', { name: 'AI settings' })).toBeTruthy()
  })

  it.each([
    { waiting: 2, problem: null },
    { waiting: 0, problem: 'The limit is reached.' },
    { waiting: 2, problem: 'The limit is reached.', enabled: false },
  ])('says nothing in the library with %o', (changes) => {
    show(<AnalysisPaused />, { ...ON, ...changes })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('names the end of a limit only while it is ahead', () => {
    const now = new Date(2026, 11, 24, 10)
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString()
    expect(resetSentence(at(24, 15), now)).toMatch(/^It ends at .*\.$/)
    expect(resetSentence(at(28, 15), now)).toMatch(/^It ends on Monday, December 28, at .*\.$/)
    expect(resetSentence(at(24, 9), now)).toBe('')
    expect(resetSentence(null, now)).toBe('')
  })
})
