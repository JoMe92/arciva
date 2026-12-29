import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import AppMenu from '../../../components/AppMenu'
import { ThemeProvider } from '../../../shared/theme'

const user = vi.hoisted(() => ({ id: 'user', analog_tools: false }))
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user, logout: vi.fn(), noteChange: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 60_000 })

let quickFix: object
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(window, { innerWidth: 1600, innerHeight: 844 })
  Element.prototype.scrollTo = () => {}
  const photo = () => ({
    id: 'a',
    status: 'READY',
    original_filename: 'a.jpg',
    metadata_warnings: [],
    metadata_state: { edits: { quick_fix: quickFix } },
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input), 'http://localhost')
      const json = (body: unknown) => new Response(JSON.stringify(body))
      if (pathname.endsWith('/projects/p/assets')) return json([photo()])
      if (pathname.endsWith('/projects/p')) return json({ id: 'p', title: 'Roll', asset_count: 1 })
      if (pathname.endsWith('/assets/a')) return json(photo())
      return new Response('{}', { status: 404 })
    })
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const edit = async () => {
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/projects/p']}>
          <AppMenu />
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
  await screen.findByText(/of 1$/)
  fireEvent.keyDown(window, { key: 'd' })
  fireEvent.keyDown(window, { key: 'q' })
  await screen.findByRole('tab', { name: /^Develop/ })
}
const filmShortcut = () => {
  fireEvent.keyDown(document.body, { key: '?' })
  const help = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
  return within(help).queryByText('N')
}
const film = () => screen.queryByRole('button', { name: /^Film development/ })

it('shows nothing about film to those who do not use it', async () => {
  user.analog_tools = false
  quickFix = { exposure: { exposure: 1 } }
  await edit()
  await screen.findByRole('slider', { name: 'Exposure' })
  fireEvent.click(screen.getByRole('tab', { name: 'Develop' }))
  expect(screen.getByText(/Is this a scan of film/)).toBeInTheDocument()
  expect(film()).toBeNull()
  fireEvent.keyDown(window, { key: 'n' })
  expect(film()).toBeNull()
  // The drafts of the project may be films, which are something else.
  expect(screen.queryByRole('button', { name: /film(?!s\b)/i })).toBeNull()
  expect(filmShortcut()).toBeNull()
})

it('is under Develop for those who do, and opens with N', async () => {
  user.analog_tools = true
  quickFix = { exposure: { exposure: 1 } }
  await edit()
  // Whoever uses these tools has other photos too.
  await screen.findByRole('slider', { name: 'Exposure' })
  fireEvent.click(screen.getByRole('tab', { name: 'Develop' }))
  expect(screen.getByText(/Is this a scan/)).toBeInTheDocument()
  expect(film()).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(screen.getByRole('tab', { name: /^Light/ }))
  fireEvent.keyDown(window, { key: 'n' })
  await waitFor(() => expect(film()).toHaveAttribute('aria-expanded', 'true'))
  expect(screen.queryByRole('slider', { name: 'Exposure' })).toBeNull()
  expect(filmShortcut()).toBeInTheDocument()
})

it('is found with N from every part of the tools and from the info', async () => {
  user.analog_tools = true
  quickFix = { exposure: { exposure: 1 } }
  await edit()
  const open = () => waitFor(() => expect(film()).toHaveAttribute('aria-expanded', 'true'))
  fireEvent.click(screen.getByRole('tab', { name: 'Detail' }))
  expect(film()).toBeNull()
  fireEvent.keyDown(window, { key: 'n' })
  await open()

  fireEvent.click(screen.getByRole('tab', { name: 'Detail' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Info' }))
  fireEvent.keyDown(window, { key: 'n' })
  await open()
  // Only the key goes there: afterwards, the part is the one that was used last.
  fireEvent.click(screen.getByRole('tab', { name: 'Detail' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Info' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Edit' }))
  expect(film()).toBeNull()
})

it('stays with photos that were developed', async () => {
  user.analog_tools = false
  quickFix = { film: { kind: 'bw', black: [0.8, 0.8, 0.8], white: [0.2, 0.2, 0.2] } }
  await edit()
  // A scan begins there.
  await waitFor(() => expect(film()).toHaveAttribute('aria-expanded', 'true'))
  expect(screen.getByRole('button', { name: 'Back to the scan' })).toBeInTheDocument()
  expect(filmShortcut()).toBeInTheDocument()
})
