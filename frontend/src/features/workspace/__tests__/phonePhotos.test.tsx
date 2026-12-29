import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import { openOutbox, waitingMarks } from '../../../shared/saving/outbox'
import { ThemeProvider } from '../../../shared/theme'

const followers = vi.hoisted(() => new Set<(change: { from: string; to: string }) => void>())
vi.mock('../../../shared/library', async (original) => ({
  ...(await original<object>()),
  onPhotoId: (listener: (change: { from: string; to: string }) => void) => {
    followers.add(listener)
    return () => followers.delete(listener)
  },
}))
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 20_000 })
vi.setConfig({ testTimeout: 90_000 })

const picture = (id: string) => `/_phone/library/${id}?size=2048`
const photo = (id: string, name: string, onPhone: boolean) => ({
  id,
  status: 'READY',
  original_filename: name,
  taken_at: '2026-06-10T10:00:00',
  metadata_warnings: [],
  rating: 0,
  color_label: 'None',
  picked: false,
  rejected: false,
  is_preview: false,
  ...(onPhone && { on_phone: true, thumb_url: picture(id), preview_url: picture(id) }),
})
let photos: ReturnType<typeof photo>[]

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
function open() {
  return render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/projects/p']}>
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
const menuOf = async (name: string) => {
  fireEvent.contextMenu(await screen.findByRole('button', { name: `Open ${name}` }))
  const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent ?? '')
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  return items.join('\n')
}

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  Object.assign(window, { innerWidth: 1280, innerHeight: 844 })
  // jsdom has none.
  Element.prototype.scrollTo = vi.fn() as never
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  photos = [photo('here-1', 'beach.jpg', true), photo('server-1', 'hill.jpg', false)]
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input), 'http://localhost')
      if (pathname.endsWith('/projects/p/assets')) return json(photos)
      if (pathname.endsWith('/projects/p')) return json({ id: 'p', title: 'Trip', asset_count: 2 })
      return new Response('{}', { status: 404 })
    })
  )
  await openOutbox('user')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('leaves out what only a server does with a photo of the phone', async () => {
  open()
  const server = await menuOf('hill.jpg')
  for (const action of ['Turn left', 'Change capture date…', 'Move to trash'])
    expect(server).toContain(action)
  const here = await menuOf('beach.jpg')
  for (const action of [
    'Turn left',
    'Change capture date…',
    'Move to trash',
    'Remove from project',
  ])
    expect(here).not.toContain(action)
  expect(here).toContain('Edit')
  expect(here).toContain('Export')
  expect(screen.getByText('On phone')).toBeInTheDocument()
})

it('offers manual masks and repairs for a photo on the phone', async () => {
  open()
  fireEvent.doubleClick(await screen.findByRole('button', { name: 'Open beach.jpg' }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Edit' }))
  expect(await screen.findByText(/Only this phone has it so far. Auto/)).toBeInTheDocument()
  expect(screen.getByText('Layers')).toBeInTheDocument()
  expect(screen.getByText('Retouch')).toBeInTheDocument()
  expect(screen.getByTestId('quickfix-exposure-slider')).toBeEnabled()
})

it('names the oldest Android that can edit', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 9; A3)')
  open()
  fireEvent.doubleClick(await screen.findByRole('button', { name: 'Open beach.jpg' }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Edit' }))
  expect(await screen.findByText(/needs Android 10 or later/)).toBeInTheDocument()
  expect(screen.queryByTestId('quickfix-exposure-slider')).not.toBeInTheDocument()
})

it('keeps the photo open when the server gives it another ID, and undoes under the new one', async () => {
  open()
  fireEvent.doubleClick(await screen.findByRole('button', { name: 'Open beach.jpg' }))
  await waitFor(() =>
    expect(document.querySelector(`img[src*="${picture('here-1')}"]`)).toBeInTheDocument()
  )
  fireEvent.keyDown(window, { key: '4' })
  await waitFor(() => expect(waitingMarks('p', 'here-1')).toMatchObject({ rating: 4 }))

  photos = [photo('new-1', 'beach.jpg', false), photos[1]]
  act(() => followers.forEach((follow) => follow({ from: 'here-1', to: 'new-1' })))
  await waitFor(() =>
    expect(document.querySelector(`img[src*="${picture('new-1')}"]`)).toBeInTheDocument()
  )
  expect(document.querySelector('img[src*="here-1"]')).not.toBeInTheDocument()

  fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
  await waitFor(() => expect(waitingMarks('p', 'new-1')).toMatchObject({ rating: 0 }))
})
