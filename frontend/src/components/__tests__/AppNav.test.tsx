import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../features/ai/useAi'
import type { Gallery } from '../../shared/api/galleries'
import { ThemeProvider } from '../../shared/theme'
import { DEFAULT_WIDTH, setAgentSplit, setAgentWidth } from '../../features/agent/agentSize'
import { setAgentOpen } from '../../features/agent/agentStore'
import { AppHeader, BottomNav } from '../AppNav'

const mocks = vi.hoisted(() => ({ compact: false }))
vi.mock('../../shared/hooks/useCompactLayout', async (original) => ({
  ...(await original<object>()),
  useCompactLayout: () => ({ compact: mocks.compact, short: false }),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'jo@example.com' }, logout: vi.fn() }),
}))

function show(path: string, news: boolean[] = [], enabled = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(
    ['galleries'],
    news.map((selection_new) => ({ selection_new }) as Gallery)
  )
  client.setQueryData(AI_KEY, { installed: true, enabled })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <AppHeader title="A page" />
          {mocks.compact ? <BottomNav /> : null}
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  mocks.compact = false
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }))
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

it.each([
  ['/library', 'All photos'],
  ['/map', 'Map'],
  ['/galleries', 'Shared galleries'],
  ['/where-else/1', 'People and things'],
  ['/this-phone', 'All photos'],
])('shows on %s where in the library the user is', (path, name) => {
  show(path)
  const nav = screen.getByRole('navigation', { name: 'Library' })
  expect(within(nav).getAllByRole('link', { current: 'page' })).toEqual([
    within(nav).getByRole('link', { name }),
  ])
})

it('shows where the pages of the library go on, and the one that is open', () => {
  const shown = vi.fn()
  const { scrollIntoView } = Element.prototype
  Element.prototype.scrollIntoView = function () {
    shown(this.textContent)
  }
  const width = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900)
  show('/trash')
  expect(shown).toHaveBeenCalledWith('Trash')
  const nav = screen.getByRole('navigation', { name: 'Library' })
  expect(nav).toHaveClass('scrolls-on')
  expect(nav).toHaveAttribute('data-more-after')
  width.mockRestore()
  Element.prototype.scrollIntoView = scrollIntoView
})

it.each(['/devices', '/switch'])('marks the settings on %s, which open it (LAY-4)', (path) => {
  show(path)
  expect(screen.getByRole('button', { name: 'Settings' })).toHaveAttribute('data-active')
})

it('leaves the pages of the library out elsewhere', () => {
  show('/')
  expect(screen.queryByRole('navigation', { name: 'Library' })).toBeNull()
})

it('keeps what is no photo out of the library', () => {
  show('/library')
  const names = within(screen.getByRole('navigation', { name: 'Library' }))
    .getAllByRole('link')
    .map((link) => link.textContent)
  expect(names).toEqual([
    'All photos',
    'Map',
    'People and things',
    'Similar photos',
    'Shared galleries',
    'Trash',
  ])
})

it.each([
  ['/', 'All projects'],
  ['/creations', 'Collages, books and films'],
])('shows on %s where below the projects the user is', (path, name) => {
  show(path)
  const nav = screen.getByRole('navigation', { name: 'Projects' })
  expect(within(nav).getAllByRole('link', { current: 'page' })).toEqual([
    within(nav).getByRole('link', { name }),
  ])
  const main = screen.getByRole('navigation', { name: 'Main' })
  expect(within(main).getByRole('link', { name: 'Projects' })).toHaveAttribute('data-active')
})

it.each(['/color-profiles', '/color-profiles/film/1'])(
  'has the color profiles as a place of their own on %s',
  (path) => {
    show(path)
    const main = screen.getByRole('navigation', { name: 'Main' })
    expect(
      within(main)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Projects', 'Library', 'Archive', 'Color profiles'])
    expect(within(main).getByRole('link', { name: 'Color profiles' })).toHaveAttribute(
      'data-active'
    )
    expect(within(main).getByRole('link', { name: 'Library' })).not.toHaveAttribute('data-active')
    expect(screen.queryByRole('navigation', { name: 'Library' })).toBeNull()
  }
)

it.each([
  ['/trash', 'Back to the library', '/library'],
  ['/creations', 'Back to the projects', '/'],
  ['/this-phone', 'Back to the library', '/library'],
  ['/devices', 'Back to the projects', '/'],
  ['/switch', 'Back to the projects', '/'],
])('has a way back on a phone from %s', (path, name, to) => {
  mocks.compact = true
  show(path)
  expect(screen.getByRole('link', { name })).toHaveAttribute('href', to)
})

it.each([false, true])('names the place of the page for screen readers (phone: %s)', (compact) => {
  mocks.compact = compact
  show('/this-phone')
  const main = screen.getByRole('navigation', { name: 'Main' })
  expect(within(main).getByRole('link', { name: 'Library' })).toHaveAttribute(
    'aria-current',
    'true'
  )
  expect(within(main).getAllByRole('link', { current: true })).toHaveLength(1)
})

it('offers the pages below the projects in the menu of a phone', () => {
  mocks.compact = true
  show('/')
  expect(screen.queryByRole('link', { name: 'Back to the projects' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(screen.getByRole('menuitem', { name: 'Collages, books and films' })).toBeInTheDocument()
  const places = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link')
  expect(places.map((link) => link.textContent)).toEqual([
    'Projects',
    'Library',
    'Archive',
    'Color profiles',
  ])
})

it.each([false, true])('tells about a selection that has arrived (phone: %s)', (compact) => {
  mocks.compact = compact
  show('/', [true, false, true])
  expect(
    screen.getByRole('link', { name: 'Library, 2 galleries with new feedback' })
  ).toBeInTheDocument()
})

it.each([false, true])('has a word on each button where there is room (AI: %s)', (enabled) => {
  show('/library', [], enabled)
  const words = within(screen.getByRole('banner'))
    .getAllByRole('button')
    .filter((button) => button.title !== 'More actions')
    .map((button) => button.textContent)
  expect(words).toEqual(['Assistant', 'Settings'])
})

it('has the settings in the menu of a phone', () => {
  mocks.compact = true
  show('/library')
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
})

it('says which account "Log out" ends', () => {
  show('/')
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveTextContent('jo@example.com')
})

it('shows the places as icons beside a wide chat, and still names them (LAY-13)', () => {
  vi.stubGlobal('innerWidth', 1280)
  vi.stubGlobal('innerHeight', 800)
  show('/library', [true], true)
  const nav = screen.getByRole('navigation', { name: 'Main' })
  const link = () => within(nav).getByRole('link', { name: 'Color profiles' })
  act(() => {
    setAgentWidth(DEFAULT_WIDTH)
    setAgentOpen(true)
  })
  expect(link()).toHaveTextContent('Color profiles')
  act(() => setAgentSplit(true))
  expect(link().textContent).toBe('')
  expect(
    within(nav).getByRole('link', { name: 'Library, 1 gallery with new feedback' })
  ).toBeTruthy()
  act(() => {
    setAgentSplit(false)
    setAgentOpen(false)
  })
})

it.each(['/', '/library', '/this-phone'])(
  'opens Phone from %s without contacting the server',
  async (path) => {
    mocks.compact = true
    const nativePromise = vi.fn(async (_plugin: string, method: string) => {
      if (method === 'state') return { canSwitch: true, parked: false }
      if (method !== 'switchLibrary') throw new Error(method)
    })
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      plugins: ['ArcivaLibrary', 'ArcivaServer'],
      nativePromise,
    })
    localStorage.setItem('arciva:photo-source', 'not-phone')
    localStorage.setItem('arciva-language', 'de')
    show(path)
    const sources = await screen.findByRole('group', { name: 'Photo library' })
    const cloud = within(sources).getByRole('button', { name: 'Cloud', pressed: true })
    fireEvent.click(cloud)
    expect(nativePromise).not.toHaveBeenCalledWith(
      'ArcivaServer',
      'switchLibrary',
      expect.anything()
    )
    const phone = within(sources).getByRole('button', { name: 'Phone', pressed: false })
    fireEvent.click(phone)
    fireEvent.click(phone)
    expect(await screen.findByText('Opening phone photos…')).toBeInTheDocument()
    await vi.waitFor(() =>
      expect(nativePromise).toHaveBeenCalledWith(
        'ArcivaServer',
        'switchLibrary',
        expect.objectContaining({
          phone: true,
          settings: expect.objectContaining({ 'arciva-language': 'de' }),
        })
      )
    )
    const switches = nativePromise.mock.calls.filter(([, method]) => method === 'switchLibrary')
    expect(switches).toHaveLength(1)
    expect(switches[0]).not.toContainEqual(
      expect.objectContaining({
        settings: expect.objectContaining({ 'arciva:photo-source': 'not-phone' }),
      })
    )
  }
)

it('offers the phone even when the cloud has never confirmed a session', async () => {
  const { default: StartWaits } = await import('../../features/auth/StartWaits')
  const nativePromise = vi.fn(async (_plugin: string, method: string) => {
    if (method === 'state') return { canSwitch: true, parked: false }
    if (method !== 'switchLibrary') throw new Error(method)
  })
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true, nativePromise })
  render(<StartWaits for="server" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open phone photos' }))
  await vi.waitFor(() =>
    expect(nativePromise).toHaveBeenCalledWith(
      'ArcivaServer',
      'switchLibrary',
      expect.objectContaining({ phone: true })
    )
  )
})
