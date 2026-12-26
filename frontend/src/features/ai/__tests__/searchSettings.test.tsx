import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchState } from '../../../shared/api/ai'
import SearchSettings from '../SearchSettings'

const STATE: SearchState = {
  service: 'TensorX',
  key: null,
  key_end: null,
  problem: null,
  prepare: true,
  prepared: 0,
  described: 1171,
  chooser: 'claude',
  programs: [
    {
      id: 'claude',
      name: 'Claude Code',
      installed: true,
      signed_in: true,
      sign_in_command: 'claude auth login',
    },
    {
      id: 'codex',
      name: 'Codex',
      installed: true,
      signed_in: false,
      sign_in_command: 'codex login',
    },
  ],
  by_itself: false,
}
const WITH_KEY: SearchState = { ...STATE, key: 'own', key_end: 'a1b2', prepared: 700 }

function show(state: SearchState, answer: () => Response = () => Response.json(state)) {
  const calls: [string, unknown][] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!init?.method) return Response.json(state)
    calls.push([
      `${init.method} ${url.replace(/.*\/v1/, '')}`,
      init.body && JSON.parse(`${init.body}`),
    ])
    return answer()
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SearchSettings />
    </QueryClientProvider>
  )
  return calls
}

describe('Settings of the search by meaning', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('checks and saves a key, and forgets it', async () => {
    const calls = show(STATE, () => Response.json(WITH_KEY))
    expect(
      ((await screen.findByRole('radio', { name: /TensorX/ })) as HTMLInputElement).disabled
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Add TensorX key…' }))
    expect(screen.getByText(/1,171 descriptions are sent to TensorX once/)).toBeTruthy()
    const field = screen.getByLabelText('TensorX key') as HTMLInputElement
    expect(field.type).toBe('password')
    fireEvent.change(field, { target: { value: ' secret-key-a1b2 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
    expect(await screen.findByText('a1b2')).toBeTruthy()
    expect(screen.queryByLabelText('TensorX key')).toBeNull()
    expect(screen.getByText('700 of 1,171 descriptions prepared')).toBeTruthy()
    expect(calls).toEqual([['PUT /ai/search/key', { key: 'secret-key-a1b2' }]])
  })

  it('keeps the form open if the key does not work', async () => {
    show(STATE, () => Response.json({ detail: 'TensorX does not accept it.' }, { status: 409 }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add TensorX key…' }))
    fireEvent.change(screen.getByLabelText('TensorX key'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
    expect((await screen.findByRole('alert')).textContent).toBe('TensorX does not accept it.')
  })

  it('warns where the key could be read on the way', async () => {
    vi.stubGlobal('isSecureContext', false)
    show(STATE)
    fireEvent.click(await screen.findByRole('button', { name: 'Add TensorX key…' }))
    expect(screen.getByText(/This connection is not encrypted/)).toBeTruthy()
  })

  it('offers the search by itself only with the service', async () => {
    const calls = show(WITH_KEY, () => Response.json({ ...WITH_KEY, chooser: 'service' }))
    const service = await screen.findByRole('radio', { name: /TensorX/ })
    expect(screen.queryByRole('switch', { name: /Search by itself/ })).toBeNull()
    fireEvent.click(service)
    fireEvent.click(await screen.findByRole('switch', { name: /Search by itself/ }))
    await waitFor(() =>
      expect(calls).toEqual([
        ['PATCH /ai/search/settings', { chooser: 'service' }],
        ['PATCH /ai/search/settings', { by_itself: true }],
      ])
    )
  })

  it('shows how to sign in to the other program', async () => {
    show(STATE)
    expect(
      ((await screen.findByRole('radio', { name: /Codex/ })) as HTMLInputElement).disabled
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to Codex' }))
    expect(screen.getByText('codex login')).toBeTruthy()
  })

  it('tells why the service refuses the key', async () => {
    show({ ...WITH_KEY, problem: 'TensorX does not accept the key.' })
    expect((await screen.findByRole('status')).textContent).toMatch(/does not accept the key/)
    expect(screen.getByRole('button', { name: 'Replace key…' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove key…' })).toBeTruthy()
  })

  it('asks before it removes a key, which cannot be shown again', async () => {
    const calls = show(WITH_KEY, () => Response.json(STATE))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove key…' }))
    expect(screen.getByRole('alert').textContent).toMatch(/Remove the key\?/)
    expect(calls).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Remove key…' }))
    const remove = screen.getByRole('button', { name: 'Remove key' })
    expect(remove.className).toContain('btn--danger-plain')
    fireEvent.click(remove)
    expect(await screen.findByRole('button', { name: 'Add TensorX key…' })).toBeTruthy()
    expect(calls).toEqual([['DELETE /ai/search/key', undefined]])
  })

  it('does not offer to remove the key of the server', async () => {
    show({ ...WITH_KEY, key: 'server', key_end: null })
    expect(await screen.findByText('The key is provided by this server.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove key…' })).toBeNull()
  })
})
