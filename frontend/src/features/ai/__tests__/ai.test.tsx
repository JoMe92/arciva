import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiState } from '../../../shared/api/ai'
import AiSettings from '../AiSettings'
import { AI_KEY, useAnalyzedPhotos } from '../useAi'

const SIGNED_OUT: AiState = {
  program: 'Claude Code',
  company: 'Anthropic',
  search_service: null,
  installed: true,
  signed_in: false,
  sign_in_command: 'claude auth login',
  enabled: false,
  problem: null,
  new: 3,
  waiting: 0,
  done: 0,
  failed: 0,
  unexplained: 0,
}
const ON = { ...SIGNED_OUT, signed_in: true, enabled: true }

function show(node: React.ReactNode, state: AiState) {
  const client = new QueryClient()
  client.setQueryData(AI_KEY, state)
  const calls: [string, unknown][] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method) calls.push([`${init.method} ${url}`, init.body && JSON.parse(`${init.body}`)])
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
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull()
    client.setQueryData(AI_KEY, { ...SIGNED_OUT, signed_in: true })
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeTruthy()
    expect(screen.getByText(/sent to Anthropic/)).toBeTruthy()
  })

  it('is switched on, and then does older photos too', async () => {
    const { calls } = show(<AiSettings />, { ...SIGNED_OUT, signed_in: true })
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze 3 photos from before' }))
    expect(await screen.findByText('0 of 3 photos analyzed')).toBeTruthy()
    expect(calls[0][0]).toMatch(/^PUT .*\/v1\/ai$/)
    expect(calls[0][1]).toEqual({ enabled: true })
    expect(calls[1][0]).toMatch(/^POST .*\/v1\/ai\/photos$/)
  })

  it('tells why photos wait', () => {
    show(<AiSettings />, { ...ON, waiting: 2, done: 1, problem: 'The limit is reached.' })
    expect(screen.getByText('1 of 3 photos analyzed')).toBeTruthy()
    expect(screen.getByText('The limit is reached.')).toBeTruthy()
  })

  it('reports only photos that are finished while somebody watches', async () => {
    const analyzed = vi.fn()
    const Watch = () => {
      useAnalyzedPhotos(analyzed)
      return null
    }
    const { client } = show(<Watch />, { ...ON, done: 4 })
    expect(analyzed).not.toHaveBeenCalled()
    client.setQueryData(AI_KEY, { ...ON, done: 5 })
    await vi.waitFor(() => expect(analyzed).toHaveBeenCalledTimes(1))
  })
})
