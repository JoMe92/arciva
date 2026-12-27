import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Library from '../Library'
import { rememberedSource, rememberSource } from '../../shared/sourceFilter'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

let features: string[] | null
let lists: ({ source?: string } | null)[]
let changes: { asset_ids: string[]; source: string | null }[]
let sources: Record<string, string | null>

beforeEach(() => {
  localStorage.clear()
  features = ['photo-source']
  lists = []
  changes = []
  sources = { camera: null, mobile: 'phone' }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/v1/features' && features) return Response.json({ features })
      if (url.pathname === '/v1/assets/source') {
        const change = JSON.parse(String(init?.body))
        changes.push(change)
        const before = Object.fromEntries(
          change.asset_ids.map((id: string) => [id, sources[id] ?? null])
        )
        for (const id of change.asset_ids) sources[id] = change.source
        return Response.json({ before })
      }
      if (url.pathname === '/v1/image-hub/assets') {
        const filters = JSON.parse(url.searchParams.get('filters') ?? 'null')
        lists.push(filters)
        const assets = Object.entries(sources)
          .filter(
            ([, source]) => !filters?.source || filters.source.startsWith('phone') === !!source
          )
          .filter(([id]) => !filters?.ids || filters.ids.includes(id))
          .map(([id, source]) => ({
            asset_id: id,
            original_filename: `${id}.jpg`,
            type: 'JPEG',
            taken_at: '2024-05-01T10:00:00',
            projects: [],
            source,
          }))
        return Response.json({ assets, total: assets.length, next_cursor: null, buckets: [] })
      }
      return new Response('{}', { status: 404 })
    })
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

function open() {
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/library']}>
          <Library />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
const tile = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}.jpg`) })
const openFilters = async () =>
  fireEvent.click(await screen.findByRole('button', { name: /^Filter/ }))

it('shows phone photos at first, and leaves them out from then on if asked to', async () => {
  open()
  expect(await tile('mobile')).toHaveAccessibleName(/from the phone/)
  expect(await tile('camera')).not.toHaveAccessibleName(/from the phone/)
  await openFilters()
  fireEvent.change(await screen.findByLabelText('Phone photos'), {
    target: { value: 'not-phone' },
  })
  await waitFor(() => expect(screen.queryByRole('button', { name: /^mobile/ })).toBeNull())
  expect(lists.at(-1)).toEqual({ source: 'not-phone' })
  expect(rememberedSource()).toBe('not-phone')
})

it('names the remembered filter, and forgets it when it is taken back', async () => {
  rememberSource('not-phone')
  open()
  await tile('camera')
  expect(lists[0]).toEqual({ source: 'not-phone' })
  fireEvent.click(await screen.findByRole('button', { name: /Without phone photos/ }))
  await tile('mobile')
  expect(rememberedSource()).toBeUndefined()
})

it('offers and names nothing that an older server does not know', async () => {
  features = null
  rememberSource('not-phone')
  open()
  await tile('mobile')
  await waitFor(() => expect(lists.at(-1)).toBeNull())
  await openFilters()
  expect(screen.queryByLabelText('Phone photos')).toBeNull()
  expect(screen.queryByText('Without phone photos')).toBeNull()
})

it('filters by one kind, but starts with the last choice about all of them', async () => {
  features = ['photo-source', 'photo-kinds']
  open()
  await tile('mobile')
  await openFilters()
  fireEvent.change(await screen.findByLabelText('Phone photos'), {
    target: { value: 'phone:document' },
  })
  await waitFor(() => expect(lists.at(-1)).toEqual({ source: 'phone:document' }))
  expect(await screen.findByLabelText('Phone photos')).toHaveValue('phone:document')
  expect(rememberedSource()).toBeUndefined()
})

it('offers no kinds that an older server does not know', async () => {
  open()
  await tile('mobile')
  await openFilters()
  await screen.findByLabelText('Phone photos')
  expect(screen.queryByRole('option', { name: 'Only documents' })).toBeNull()
})

it('remembers to leave out screenshots and documents, but not for an older server', async () => {
  rememberSource('no-screenshots-or-documents')
  features = ['photo-source', 'photo-kinds']
  open()
  await screen.findByRole('button', { name: /Without screenshots and documents/ })
  expect(lists.at(-1)).toEqual({ source: 'no-screenshots-or-documents' })
  cleanup()
  features = ['photo-source']
  open()
  await tile('mobile')
  await waitFor(() => expect(lists.at(-1)).toBeNull())
  expect(screen.queryByText('Without screenshots and documents')).toBeNull()
})
