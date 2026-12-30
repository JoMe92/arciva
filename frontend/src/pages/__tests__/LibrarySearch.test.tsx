import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Library from '../Library'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))

const QUESTION = 'Women on a cliff'
const TOTAL = 4321

/** The filters of each list the page asked for, photos as well as folders and dates. */
let lists: (Record<string, unknown> | null)[]
let answers: ((response: Response) => void)[]

const photo = (id: string) => ({
  asset_id: id,
  original_filename: `${id}.jpg`,
  type: 'JPEG',
  taken_at: '2024-05-01T10:00:00',
  projects: [],
})

beforeEach(() => {
  lists = []
  answers = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/v1/ai')
        return Response.json({ enabled: true, can_search: true, done: TOTAL })
      if (url.pathname === '/v1/ai/search')
        return new Promise<Response>((resolve) => answers.push(resolve))
      if (url.pathname === '/v1/image-hub/projects') return Response.json({ projects: [] })
      if (url.pathname === '/v1/smart-albums') return Response.json([])
      if (url.pathname === '/v1/image-hub/folders') {
        lists.push(JSON.parse(url.searchParams.get('filters') ?? 'null'))
        return Response.json([{ path: '2024', asset_count: TOTAL, exported: false }])
      }
      if (url.pathname === '/v1/image-hub/assets') {
        const filters = JSON.parse(url.searchParams.get('filters') ?? 'null')
        lists.push(filters)
        const ids: string[] = filters?.ids ?? ['any']
        const total = filters?.ids ? ids.length : TOTAL
        return Response.json({ assets: ids.map(photo), total, next_cursor: null, buckets: [] })
      }
      return new Response('{}', { status: 404 })
    })
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.assign(window, { innerWidth: 1024, innerHeight: 768 })
})

function open(width: number) {
  Object.assign(window, { innerWidth: width, innerHeight: 844 })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/library']}>
          <Library />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

const tile = (name: string) => screen.queryByRole('button', { name: new RegExp(`^${name}.jpg`) })
const numbers = () => screen.queryAllByText(/4,321|\d+ photos?\b/).map((node) => node.textContent)

async function ask() {
  await waitFor(() => expect(tile('any')).toBeInTheDocument())
  const field = screen.getByLabelText('Search photos')
  fireEvent.change(field, { target: { value: QUESTION } })
  await screen.findByRole('button', { name: 'Search by meaning' })
  const before = lists.length
  fireEvent.keyDown(field, { key: 'Enter' })
  await waitFor(() => expect(answers).toHaveLength(1))
  // Longer than the pause after typing.
  await new Promise((resolve) => setTimeout(resolve, 400))
  return before
}

for (const [device, width] of [
  ['phone', 390],
  ['desktop', 1280],
] as const) {
  it(`shows no photo and no number until the search by meaning has an answer, ${device}`, async () => {
    open(width)
    const before = await ask()
    expect(
      screen.getByRole('heading', { name: 'Looking for photos that fit…' })
    ).toBeInTheDocument()
    expect(tile('any')).toBeNull()
    expect(numbers()).toEqual([])
    expect(lists.slice(before)).toEqual([])

    answers[0](Response.json({ photos: ['cliff'], searched: TOTAL }))
    await waitFor(() => expect(tile('cliff')).toBeInTheDocument())
    expect(screen.getByText('Best matches first')).toBeInTheDocument()
    expect(numbers()).toContain('1 photo')
    expect(lists.slice(before)).toEqual([{ ids: ['cliff'] }])
  })

  it(`shows why the search by meaning failed instead of all photos, ${device}`, async () => {
    open(width)
    const before = await ask()
    answers[0](Response.json({ detail: 'The 5-hour limit is reached.' }, { status: 503 }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The 5-hour limit is reached.')
    expect(tile('any')).toBeNull()
    expect(numbers()).toEqual([])
    expect(lists.slice(before)).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(answers).toHaveLength(2))
    expect(tile('any')).toBeNull()
    answers[1](Response.json({ photos: ['cliff'], searched: TOTAL }))
    await waitFor(() => expect(tile('cliff')).toBeInTheDocument())
    expect(lists.slice(before)).toEqual([{ ids: ['cliff'] }])
  })
}

it('counts no folders of the whole library while it searches', async () => {
  open(1280)
  await waitFor(() => expect(tile('any')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Folders' }))
  expect(await screen.findByRole('button', { name: /^2024/ })).toBeInTheDocument()
  const before = await ask()
  expect(screen.queryByRole('button', { name: /^2024/ })).toBeNull()
  expect(numbers()).toEqual([])
  expect(lists.slice(before)).toEqual([])
})

it('goes back to the words when the search by meaning is cancelled', async () => {
  open(390)
  await ask()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(tile('any')).toBeInTheDocument())
  expect(lists.at(-1)).toEqual({ search: QUESTION })
})
