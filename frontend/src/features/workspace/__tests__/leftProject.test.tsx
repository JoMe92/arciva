import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import { ThemeProvider } from '../../../shared/theme'
import { openOutbox, queueEdits } from '../../../shared/saving/outbox'
import { leftProjectList } from '../leftProjects'
import { file } from './smallProject'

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

const LEFT = /^You see the project as you left it/
let photos: ReturnType<typeof file>[]
/** What the server answers to the question for the photos. */
let status: number | 'offline'
let client: QueryClient

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  photos = [file('a'), file('b')]
  status = 200
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  Object.assign(window, { innerWidth: 1440, innerHeight: 844 })
  // The test environment does not know it.
  Element.prototype.scrollTo ??= () => {}
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (status === 'offline') throw new TypeError('Failed to fetch')
      const { pathname } = new URL(String(input), 'http://localhost')
      if (pathname.endsWith('/projects/p/assets'))
        return new Response(JSON.stringify(status === 200 ? photos : {}), { status })
      if (pathname.endsWith('/projects/p'))
        return new Response(JSON.stringify({ id: 'p', title: 'Norway', asset_count: 2 }))
      return new Response('{}', { status: 404 })
    })
  )
})
afterEach(() => {
  act(() => onlineManager.setOnline(true))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Opens the project, and leaves it for another page. */
async function openAndLeave() {
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/projects/p']}>
          <Link to="/other">Leave</Link>
          <Link to="/projects/p">Come back</Link>
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
            <Route path="/other" element={<p>Another page</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
  await screen.findAllByText(/^2 photos/)
  fireEvent.click(screen.getByText('Leave'))
  await screen.findByText('Another page')
}

function goOffline() {
  status = 'offline'
  act(() => onlineManager.setOnline(false))
}
const comeBack = () => fireEvent.click(screen.getByText('Come back'))

it('shows the photos of a project that was left, also without a connection', async () => {
  await openAndLeave()
  goOffline()
  comeBack()
  expect(await screen.findByText(LEFT)).toBeInTheDocument()
  expect(screen.getAllByText(/^2 photos/).length).toBeGreaterThan(0)

  // And once more, from the list that was kept.
  fireEvent.click(screen.getByText('Leave'))
  comeBack()
  expect(await screen.findByText(LEFT)).toBeInTheDocument()

  photos = [...photos, file('c')]
  status = 200
  act(() => onlineManager.setOnline(true))
  expect((await screen.findAllByText(/^3 photos/)).length).toBeGreaterThan(0)
  await waitFor(() => expect(screen.queryByText(LEFT)).toBeNull())
})

it('shows nothing of it after a logout', async () => {
  await openAndLeave()
  // As a logout does it.
  act(() => client.clear())
  goOffline()
  comeBack()
  expect((await screen.findAllByText('No connection')).length).toBeGreaterThan(0)
  expect(screen.queryByText(/^2 photos/)).toBeNull()
})

it('keeps nothing when the logout closes the project', async () => {
  await openAndLeave()
  comeBack()
  await screen.findAllByText(/^2 photos/)
  act(() => client.clear())
  fireEvent.click(screen.getByText('Leave'))
  expect(client.getQueryData(['left-projects'])).toBeUndefined()
})

it('does not show photos that the server refuses', async () => {
  await openAndLeave()
  status = 403
  comeBack()
  expect(await screen.findByText(/The photos could not be loaded/)).toBeInTheDocument()
  expect(screen.queryByText(LEFT)).toBeNull()
})

it('resumes with waiting edits ahead of the kept list and drops both on account change', async () => {
  const bright = { exposure: { exposure: 1 } }
  photos = [file('a', bright), file('b', bright)]
  await openOutbox('user')
  try {
    await openAndLeave()
    goOffline()
    queueEdits('p', { a: {}, b: { exposure: { exposure: -1 } } })
    comeBack()
    await screen.findByText(LEFT)
    const resumed = leftProjectList(client, 'p')!.edits
    expect(resumed.hasEdits('a')).toBe(false)
    expect(resumed.get('b').exposure.exposure).toBe(-1)
    fireEvent.click(screen.getByText('Leave'))
    act(() => client.clear())
    await act(() => openOutbox('another-account'))
    expect(leftProjectList(client, 'p')).toBeNull()
    status = 200
    act(() => onlineManager.setOnline(true))
    comeBack()
    await screen.findAllByText(/^2 photos/)
    const other = leftProjectList(client, 'p')!.edits
    expect(other.get('a').exposure.exposure).toBe(1)
    expect(other.get('b').exposure.exposure).toBe(1)
  } finally {
    await act(() => openOutbox(null))
  }
})
