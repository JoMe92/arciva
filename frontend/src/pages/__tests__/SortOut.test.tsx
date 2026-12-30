import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../../shared/theme'
import SortOut from '../SortOut'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

type Photo = { id: string; pair?: string; onPhone?: boolean }
let features: string[] | null
let photos: Photo[]
let groups: object
let calls: [path: string, body: { asset_ids: string[]; keep?: boolean }][]
let lists: { filters: { aiDiscards?: boolean }; cursor: number }[]
let refuse: string | null
let moved: number | undefined
const PAGE = 100

const group = (number: number) => ({ photos: number, bytes: number * 2 ** 20 })

beforeEach(() => {
  features = ['phone-ai']
  photos = ['a', 'b', 'c'].map((id) => ({ id }))
  groups = {
    everything: group(1240),
    suggested: group(3),
    kinds: { photo: group(800), screenshot: group(1), document: group(0) },
  }
  calls = []
  lists = []
  refuse = null
  moved = undefined
  const gone = new Set<string>()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost')
      const path = url.pathname
      if (path === '/v1/features' && features) return Response.json({ features })
      if (path === '/v1/assets/sort-out') return Response.json(groups)
      if (init?.body) {
        const body = JSON.parse(String(init.body))
        calls.push([path, body])
        if (path === refuse) return Response.json({ detail: 'Disk is full.' }, { status: 500 })
        const back = path === '/v1/trash/restore' || body.keep === false
        for (const id of body.asset_ids)
          if (back) gone.delete(id)
          else gone.add(id)
        return Response.json({
          changed: path === '/v1/assets/keep' ? body.asset_ids : (moved ?? body.asset_ids.length),
        })
      }
      if (path === '/v1/image-hub/assets') {
        const cursor = Number(url.searchParams.get('cursor') ?? 0)
        const filters = JSON.parse(url.searchParams.get('filters') ?? '{}')
        if (!filters.ids) lists.push({ filters, cursor })
        const left = photos.filter(({ id }) => !gone.has(id))
        const page = left.slice(cursor, cursor + PAGE)
        return Response.json({
          assets: page.map(({ id, pair, onPhone }) => ({
            asset_id: id,
            original_filename: `${id}.jpg`,
            type: 'JPEG',
            preview_url: `/preview/${id}.jpg`,
            ai_discard: true,
            is_paired: Boolean(pair),
            pair_id: pair,
            on_phone: onPhone,
            projects: [],
          })),
          total: left.length,
          next_cursor: cursor + PAGE < left.length ? String(cursor + PAGE) : null,
        })
      }
      if (path.startsWith('/v1/ai/photos/'))
        return Response.json({
          worth: { missed: 3, reason: 'accident', sentence: 'Only a pocket.', suggested: true },
        })
      return new Response('{}', { status: 404 })
    })
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const LibraryState = () => <p data-testid="library">{JSON.stringify(useLocation().state)}</p>
const show = () =>
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/sort-out']}>
          <Routes>
            <Route path="/sort-out" element={<SortOut />} />
            <Route path="/library" element={<LibraryState />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
const openGroup = async (title = 'Suggested to delete') => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: `One by one: ${title}` }))
  return screen.findByRole('dialog', { name: `One by one: ${title}` })
}
const shown = (name: string) => screen.findByAltText(`${name}.jpg`)
const press = (key: string, more = {}) =>
  fireEvent.keyDown(screen.getByRole('dialog'), { key, ...more })

it('leads to photos of unknown origin, also without any other photo of a phone', async () => {
  groups = { everything: group(0), suggested: group(0), kinds: {}, unknown: group(7) }
  show()
  const card = await screen.findByRole('region', { name: 'Unknown origin' })
  expect(card).toHaveTextContent('7 photos')
  expect(screen.queryByText(/from your phone\. Nothing/)).toBeNull()
  fireEvent.click(within(card).getByRole('link', { name: 'Show all: Unknown origin' }))
  expect(screen.getByTestId('library')).toHaveTextContent('{"source":"unknown"}')
})

it('shows the groups that have photos, with number and size', async () => {
  show()
  expect(await screen.findByText(/^1,240 photos · 1.21 GB from your phone/)).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Suggested to delete' })).toHaveTextContent('3 photos')
  expect(screen.getByRole('region', { name: 'Screenshots' })).toHaveTextContent('1 photo')
  expect(screen.queryByRole('region', { name: 'Documents' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
  const scenes = within(screen.getByRole('region', { name: 'Several shots of a scene' }))
  expect(scenes.getByRole('link')).toHaveAttribute('href', '/similar')
})

it.each([
  ['Show all: Suggested to delete', { aiDiscards: true }],
  ['Show all: Screenshots', { source: 'phone:screenshot' }],
])('opens the library with the filter of %s', async (name, state) => {
  show()
  fireEvent.click(await screen.findByRole('link', { name }))
  expect(JSON.parse(screen.getByTestId('library').textContent!)).toEqual(state)
})

it('narrows screenshots down to old ones', async () => {
  show()
  fireEvent.click(await screen.findByRole('link', { name: 'Older than a year' }))
  const { source, dateTo } = JSON.parse(screen.getByTestId('library').textContent!)
  expect(source).toBe('phone:screenshot')
  const age = Date.now() - new Date(`${dateTo}T12:00`).getTime()
  expect(Math.round(age / 86_400_000)).toBeGreaterThanOrEqual(364)
  expect(Math.round(age / 86_400_000)).toBeLessThanOrEqual(367)
})

it('says that an older server cannot do it', async () => {
  features = []
  show()
  expect(await screen.findByText('Your server is older than this page')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /^Show all/ })).toBeNull()
})

it('copes with fields that are missing in the answer', async () => {
  groups = {}
  show()
  expect(await screen.findByText('No photos of a phone yet')).toBeInTheDocument()
})

it('goes through a group with the buttons, and says why', async () => {
  await openGroup()
  await shown('a')
  expect(await screen.findByText('Probably taken by accident')).toBeInTheDocument()
  expect(lists[0].filters).toEqual({ aiDiscards: true })
  fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
  await shown('b')
  fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
  await shown('c')
  expect(screen.getByText(/1 photo left$/)).toBeInTheDocument()
  await waitFor(() =>
    expect(calls).toEqual([
      ['/v1/assets/keep', { asset_ids: ['a'], keep: true }],
      ['/v1/trash', { asset_ids: ['b'] }],
    ])
  )
  press('ArrowUp')
  expect(await screen.findByText('That was the last photo')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('2 photos kept · 1 photo in the trash')
})

it('takes back one decision after the other', async () => {
  await openGroup()
  await shown('a')
  press('ArrowUp')
  await shown('b')
  press('ArrowDown')
  await shown('c')
  press('z', { ctrlKey: true })
  await shown('b')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await shown('a')
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await waitFor(() =>
    expect(calls.slice(2)).toEqual([
      ['/v1/trash/restore', { asset_ids: ['b'] }],
      ['/v1/assets/keep', { asset_ids: ['a'], keep: false }],
    ])
  )
})

it('brings a photo back that the server does not take', async () => {
  refuse = '/v1/trash'
  photos = [{ id: 'a' }]
  await openGroup()
  await shown('a')
  press('Delete')
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The photo is back, as this did not work. Disk is full.'
  )
  await shown('a')
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
})

it('does not undo a decision for a whole pair after only one file moved (SEL-9)', async () => {
  photos = [{ id: 'raw', pair: 'p' }, { id: 'jpg', pair: 'p' }, { id: 'next' }]
  moved = 1
  await openGroup('Screenshots')
  await shown('raw')
  press('ArrowDown')
  expect(await screen.findByRole('alert')).toHaveTextContent('The list changed.')
  await shown('next')
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  press('z', { ctrlKey: true })
  expect(calls).toEqual([['/v1/trash', { asset_ids: ['raw', 'jpg'] }]])
})

it('moves both files of a pair, and skips photos that only the phone has', async () => {
  photos = [
    { id: 'here', onPhone: true },
    { id: 'raw', pair: 'p' },
    { id: 'jpg', pair: 'p' },
  ]
  await openGroup('Screenshots')
  await shown('raw')
  press('ArrowDown')
  await waitFor(() => expect(calls).toEqual([['/v1/trash', { asset_ids: ['raw', 'jpg'] }]]))
  expect(await screen.findByText('That was the last photo')).toBeInTheDocument()
})

it('skips no photo when the next ones are loaded', async () => {
  photos = Array.from({ length: 130 }, (_, number) => ({ id: `n${number}` }))
  await openGroup()
  await shown('n0')
  for (let number = 0; number < 95; number++) press('ArrowDown')
  await shown('n95')
  // Those that are in the trash have left the list by then.
  await waitFor(() => expect(lists).toHaveLength(2))
  expect(lists[1].cursor).toBeLessThan(20)
  await waitFor(() => expect(screen.getByText(/35 photos left$/)).toBeInTheDocument())
  for (let number = 95; number < 129; number++) press('ArrowDown')
  await shown('n129')
  expect(await screen.findByText(/1 photo left$/)).toBeInTheDocument()
  await waitFor(() => expect(new Set(calls.flatMap(([, body]) => body.asset_ids)).size).toBe(129))
}, 60_000)

it('follows the finger up and down', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
  await openGroup()
  await shown('a')
  expect(screen.getByTestId('photo-area')).toHaveClass('bg-photo-ground')
  const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', y: number) => {
    const area = screen.getByTestId('photo-area')
    const event = createEvent[type](area, { button: 0 })
    const values = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: y, button: 0 }
    for (const [name, value] of Object.entries(values))
      Object.defineProperty(event, name, { value })
    fireEvent(area, event)
  }
  const swipe = async (from: number, to: number) => {
    pointer('pointerDown', from)
    pointer('pointerMove', to)
    const transform = (screen.getByTestId('photo-area').firstElementChild as HTMLElement).style
      .transform
    expect(transform).toBe(`translate3d(0, ${to - from}px, 0)`)
    pointer('pointerUp', to)
    await act(() => new Promise((done) => setTimeout(done, 250)))
  }
  await swipe(300, 100)
  await shown('b')
  await swipe(100, 300)
  await shown('c')
  await waitFor(() => expect(calls.map(([path]) => path)).toEqual(['/v1/assets/keep', '/v1/trash']))
})

it('closes with Escape, and the groups are counted anew', async () => {
  await openGroup()
  await shown('a')
  const asked = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/sort-out')).length
  const before = asked()
  press('ArrowDown')
  press('Escape')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await waitFor(() => expect(asked()).toBeGreaterThan(before))
})
