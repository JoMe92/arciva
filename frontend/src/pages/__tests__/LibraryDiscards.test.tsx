import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../../shared/theme'
import Library from '../Library'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

let features: string[]
let kept: { asset_ids: string[]; keep: boolean }[]
let lists: ({ aiDiscards?: boolean } | null)[]
let suggested: Record<string, boolean>

beforeEach(() => {
  // Wide enough for all actions beside the filters.
  window.innerWidth = 1440
  localStorage.clear()
  features = ['photo-source', 'phone-ai']
  kept = []
  lists = []
  suggested = { old: true, good: false }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/v1/features') return Response.json({ features })
      if (url.pathname === '/v1/ai')
        return Response.json({ installed: true, enabled: true, done: 2, waiting: 0 })
      if (url.pathname === '/v1/assets/keep') {
        const body = JSON.parse(String(init?.body))
        kept.push(body)
        for (const id of body.asset_ids) suggested[id] = !body.keep
        return Response.json({ changed: body.asset_ids })
      }
      if (url.pathname.startsWith('/v1/ai/photos/'))
        return Response.json({
          worth: { missed: 3, reason: 'outdated', sentence: 'An old plan.', suggested: true },
        })
      if (url.pathname === '/v1/image-hub/assets') {
        const filters = JSON.parse(url.searchParams.get('filters') ?? 'null')
        if (!filters?.ids) lists.push(filters)
        const assets = Object.entries(suggested)
          .filter(([id, is]) => (!filters?.aiDiscards || is) && (filters?.ids ?? [id]).includes(id))
          .map(([id, ai_discard]) => ({
            asset_id: id,
            original_filename: `${id}.jpg`,
            type: 'JPEG',
            taken_at: '2024-05-01T10:00:00',
            projects: [],
            source: 'phone',
            // An older server does not know it.
            ...(features.includes('phone-ai') && { ai_discard }),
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
})

const open = (state?: object) =>
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[{ pathname: '/library', state }]}>
          <Library />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
const tile = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}.jpg`) })

it('marks the photo, and says why in the large view', async () => {
  open()
  expect(await tile('old')).toHaveAccessibleName(/suggested to delete/)
  expect(await tile('good')).not.toHaveAccessibleName(/suggested to delete/)
  fireEvent.click(await tile('old'))
  const dialog = within(await screen.findByRole('dialog', { name: 'old.jpg' }))
  expect(await dialog.findByText('Probably out of date')).toBeInTheDocument()
  expect(dialog.getByText('An old plan.')).toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(dialog.queryByText('An old plan.')).toBeNull())
  expect(kept).toEqual([{ asset_ids: ['old'], keep: true }])
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(kept.at(-1)).toEqual({ asset_ids: ['old'], keep: false }))
  expect(await dialog.findByText('An old plan.')).toBeInTheDocument()
})

it('opens with the group that was asked for, and lets go of what is kept', async () => {
  open({ aiDiscards: true })
  await tile('old')
  expect(lists.at(-1)).toEqual({ aiDiscards: true })
  expect(screen.queryByRole('button', { name: /^good/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Select old.jpg' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: /^old/ })).toBeNull())
  expect(await screen.findByText(/^1 photo kept\./)).toBeInTheDocument()
})

it('offers and names nothing of it with an older server', async () => {
  features = ['photo-source']
  open({ aiDiscards: true })
  await tile('good')
  await waitFor(() => expect(lists.at(-1)?.aiDiscards).toBeUndefined())
  fireEvent.click(await screen.findByRole('button', { name: /^Filter/ }))
  expect(screen.queryByText('Suggested to delete')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Sort out phone photos' })).toBeNull()
})
