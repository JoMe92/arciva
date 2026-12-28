import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../features/ai/useAi'
import type { Gallery } from '../../shared/api/galleries'
import { ThemeProvider } from '../../shared/theme'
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

it.each([
  ['/library', 'All photos'],
  ['/map', 'Map'],
  ['/galleries', 'Shared galleries'],
  ['/where-else/1', 'People and things'],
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

it('leaves the pages of the library out elsewhere', () => {
  show('/')
  expect(screen.queryByRole('navigation', { name: 'Library' })).toBeNull()
})

it('has a way back on a phone', () => {
  mocks.compact = true
  show('/trash')
  expect(screen.getByRole('link', { name: 'Back to the library' })).toHaveAttribute(
    'href',
    '/library'
  )
})

it.each([false, true])('tells about a selection that has arrived (phone: %s)', (compact) => {
  mocks.compact = compact
  show('/', [true, false, true])
  expect(screen.getByRole('link', { name: 'Library, 2 new selections' })).toBeInTheDocument()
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
