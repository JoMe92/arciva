import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import * as outbox from '../../../shared/saving/outbox'
import { ThemeProvider } from '../../../shared/theme'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 60_000 })

const withExposure = (exposure: number) => ({
  id: 'a',
  status: 'READY',
  original_filename: 'a.jpg',
  metadata_warnings: [],
  metadata_state: { edits: { quick_fix: { exposure: { exposure } } } },
})
let lists: number
/** From the phone, and older than the edits in the list of the project. */
let details: () => Response

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  lists = 0
  details = () =>
    new Response(JSON.stringify(withExposure(-1)), { headers: { 'X-Arciva-Kept': '1' } })
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(window, { innerWidth: 1600, innerHeight: 844 })
  // The test environment does not know it.
  Element.prototype.scrollTo = () => {}
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input), 'http://localhost')
      const json = (body: unknown) => new Response(JSON.stringify(body))
      if (pathname.endsWith('/projects/p/assets')) {
        lists += 1
        return json([withExposure(1)])
      }
      if (pathname.endsWith('/projects/p'))
        return json({ id: 'p', title: 'Norway', asset_count: 1 })
      if (pathname.endsWith('/assets/a')) return details()
      return new Response('{}', { status: 404 })
    })
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const connection = (connected: boolean) =>
  act(
    async () =>
      void window.dispatchEvent(Object.assign(new Event('arciva:connection'), { connected }))
  )

it('shows edits of the phone until the server knows them', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/projects/p']}>
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
  await screen.findByText(/of 1$/)
  await connection(false)
  fireEvent.keyDown(window, { key: 'd' })
  fireEvent.keyDown(window, { key: 'q' })
  const exposure = await screen.findByRole('slider', { name: 'Exposure' })
  await waitFor(() =>
    expect(
      client.getQueriesData({
        predicate: ({ state }) => Boolean((state.data as { kept?: boolean })?.kept),
      })
    ).toHaveLength(1)
  )
  expect(exposure).toHaveAttribute('aria-valuetext', expect.stringMatching(/^\+?1/))

  // The list from before the waiting edits would bring back what they have changed.
  let sent = (_: boolean) => {}
  vi.spyOn(outbox, 'sendNow').mockReturnValue(new Promise((resolve) => (sent = resolve)))
  const before = lists
  await connection(true)
  expect(lists).toBe(before)
  await act(async () => sent(true))
  await waitFor(() => expect(lists).toBeGreaterThan(before))

  // The answer of the server counts.
  details = () => new Response(JSON.stringify(withExposure(-1)))
  await act(() => client.invalidateQueries())
  await waitFor(() =>
    expect(exposure).toHaveAttribute('aria-valuetext', expect.stringMatching(/^[-−]1/))
  )
})
