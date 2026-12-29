import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchState } from '../../../shared/api/ai'
import SearchSettings from '../SearchSettings'

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'anna' } }) }))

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
  look: 'on',
  candidates: 120,
}
const WITH_KEY: SearchState = { ...STATE, key: 'own', key_end: 'a1b2', prepared: 700 }

/** The ways to find candidates, each with its name, its state and what it does. */
const ways = async () =>
  within(await screen.findByRole('list', { name: '1. Find candidates' }))
    .getAllByRole('listitem')
    .map((way) => way.textContent)

function show(state: Partial<SearchState>, answer: () => Response = () => Response.json(state)) {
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

  it('says that a search needs no key, and which ways are on', async () => {
    show({ ...STATE, look: 'off' })
    const [words, look, comparison] = await ways()
    expect(screen.getByText(/Neither needs a key, and no photo is sent/)).toBeTruthy()
    expect(screen.getByText(/^Picks up to 120 photos that could fit/)).toBeTruthy()
    expect(words).toMatch(
      /^Search wordsOnWith more than 120 described photos, Claude Code is asked first/
    )
    expect(look).toMatch(/^Look of the photosOff.*turn it on below, with “Find animals and things”/)
    expect(comparison).toMatch(/^Comparison by TensorXOffOptional: searches work without it\./)
    expect(comparison).toMatch(
      /With more than 120 of them, Claude Code is then asked once per search instead of twice\./
    )
    expect(comparison).toMatch(/about 7 US cents once for 10,000 photos.*never photos/)
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('tells apart a look that is compared and one that is not ready', async () => {
    show({ ...STATE, look: 'waiting' })
    expect((await ways())[1]).toMatch(/^Look of the photosNot ready yet.*It starts by itself/)
    cleanup()
    show(STATE)
    expect((await ways())[1]).toMatch(
      /^Look of the photosOnCompared on your server.*description\.$/
    )
  })

  it('claims nothing that an older server does not say', async () => {
    const { look: _look, candidates: _candidates, ...older } = STATE
    show(older)
    expect((await ways()).map((way) => way?.slice(0, 12))).toEqual(['Search words', 'Comparison b'])
    expect(screen.getByText(/^Picks up to 120 photos/)).toBeTruthy()
  })

  it('names who makes the search words, until the service compares', async () => {
    show({ ...WITH_KEY, chooser: 'service' })
    expect((await ways())[0]).toMatch(/TensorX is asked first, to turn your question into search/)
    expect(screen.getByText(/Until nearly all are prepared, searches work as without/)).toBeTruthy()
    cleanup()
    // 9 of 10 are enough for the server.
    show({ ...WITH_KEY, prepared: 1100 })
    await screen.findByText('1,100 of 1,171 descriptions prepared')
    expect(screen.queryByText(/Until nearly all/)).toBeNull()
    const [words, , comparison] = await ways()
    expect(words).toMatch(/The words of your question are looked up in the descriptions\./)
    expect(comparison).not.toMatch(/Optional/)
    expect(comparison).toMatch(
      /With more than 120 of them, Claude Code is then asked once per search instead of twice\./
    )
  })

  it('says whether a search works right now', async () => {
    show(STATE)
    expect(await screen.findByText('Ready, with Claude Code')).toBeTruthy()
    cleanup()
    show({ ...STATE, described: 0 })
    expect(await screen.findByText('No photo has a description yet')).toBeTruthy()
    expect((await ways())[0]).toMatch(/^Search wordsNot ready yet/)
    cleanup()
    // Signed out after Codex was chosen.
    show({ ...STATE, chooser: 'codex' })
    expect(await screen.findByText('Codex is not ready, see step 2.')).toBeTruthy()
    expect((await ways())[0]).toMatch(/^Search wordsNot ready yet/)
  })

  it('does not promise a small library what a key only changes in a large one', async () => {
    show({ ...STATE, described: 120 })
    expect(await screen.findByText(/^Up to 120 descriptions are all read in step 2/)).toBeTruthy()
  })

  it('names no price of a service it does not know', async () => {
    show({ ...WITH_KEY, service: 'Other' })
    expect((await ways())[2]).toMatch(/Other bills you for it\./)
    expect(document.body.textContent).not.toMatch(/US cent/)
  })

  it('turns the comparison off without removing the key', async () => {
    const calls = show(WITH_KEY, () => Response.json({ ...WITH_KEY, prepare: false }))
    const comparison = (await screen.findByRole('switch', {
      name: 'Comparison by TensorX',
    })) as HTMLInputElement
    expect(comparison.checked).toBe(true)
    fireEvent.click(comparison)
    await waitFor(() => expect(comparison.checked).toBe(false))
    expect(calls).toEqual([['PATCH /ai/search/settings', { prepare: false }]])
    expect(screen.getByText('a1b2')).toBeTruthy()
  })

  it('says what it changes who chooses the photos', async () => {
    show(STATE)
    const hint = async (name: RegExp) =>
      (await screen.findByRole('radio', { name })).closest('label')?.textContent
    expect(await hint(/Claude Code/)).toMatch(/Uses your plan/)
    expect(await hint(/TensorX/)).toMatch(/Needs a key, see step 1\./)
    cleanup()
    show(WITH_KEY)
    expect(await hint(/TensorX/)).toMatch(/about 1 US cent per search .*Your plan is only used if/)
    cleanup()
    show({ ...WITH_KEY, key: 'server', key_end: null })
    expect(await hint(/TensorX/)).toMatch(/With the key of this server\./)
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

  it('can sign in for search alone and keeps Claude selected until a separate choice', async () => {
    const client = new QueryClient()
    client.setQueryData(['server-features'], ['codex-sign-in'])
    let ready = false
    const changes: string[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method) changes.push(init.method + ' ' + new URL(url).pathname)
      if (url.endsWith('/codex/sign-in')) return Response.json({ id: 'login', code: 'ABCD-12345' })
      if (url.endsWith('/sign-in/login')) return Response.json(!ready)
      return Response.json({
        ...STATE,
        programs: STATE.programs.map((program) => ({
          ...program,
          signed_in: program.signed_in || ready,
        })),
      })
    })
    render(
      <QueryClientProvider client={client}>
        <SearchSettings />
      </QueryClientProvider>
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Codex' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with ChatGPT' }))
    expect(await screen.findByText('ABCD-12345')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Codex/ })).toBeDisabled()
    ready = true
    await client.invalidateQueries({ queryKey: ['codex-sign-in'] })
    await waitFor(() => expect(screen.getByRole('radio', { name: /Codex/ })).toBeEnabled())
    expect(screen.getByRole('radio', { name: /Claude Code/ })).toBeChecked()
    expect(changes).toEqual(['POST /v1/ai/codex/sign-in'])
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
