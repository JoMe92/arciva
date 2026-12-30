import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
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

const PHOTOS = ['one', 'two', 'three'].map((id) => ({
  id,
  status: 'READY',
  original_filename: `${id}.jpg`,
  taken_at: '2024-05-01T10:00:00',
  metadata_warnings: [],
  rating: 0,
  color_label: 'None',
  picked: false,
  rejected: false,
  is_preview: false,
}))

let photos: typeof PHOTOS
/** Requests for photos of the project or the library. */
let lists: string[]
let answers: ((response: Response) => void)[]

beforeEach(() => {
  photos = PHOTOS
  lists = []
  answers = []
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/v1/ai')
        return Response.json({ enabled: true, can_search: true, done: 3 })
      if (url.pathname === '/v1/ai/search')
        return new Promise<Response>((resolve) => answers.push(resolve))
      if (url.pathname.endsWith('/assets/changes'))
        return Response.json({
          until: 'now',
          complete: true,
          processing: 0,
          developing: 0,
          total: photos.length,
          items: [],
        })
      if (/\/projects\/p\/assets$|\/image-hub\/assets/.test(url.pathname)) {
        lists.push(url.pathname)
        return Response.json(url.pathname.includes('image-hub') ? { ids: [] } : photos)
      }
      if (url.pathname.endsWith('/creations')) return Response.json([])
      if (url.pathname.endsWith('/projects/p'))
        return Response.json({ id: 'p', title: 'Norway', asset_count: photos.length })
      return new Response('{}', { status: 404 })
    })
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function ask(width: number) {
  Object.assign(window, { innerWidth: width, innerHeight: 844 })
  render(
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
  await screen.findByRole('button', { name: 'Open one.jpg' })
  fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  const field = await screen.findByLabelText('Search photos')
  fireEvent.change(field, { target: { value: 'Women on a cliff' } })
  await screen.findAllByRole('button', { name: 'Search by meaning' })
  const before = lists.length
  fireEvent.keyDown(field, { key: 'Enter' })
  await waitFor(() => expect(answers).toHaveLength(1))
  // Longer than the pause after typing.
  await new Promise((resolve) => setTimeout(resolve, 400))
  return before
}

const shown = () => screen.queryAllByRole('button', { name: /^Open .*\.jpg/, hidden: true })
const numbers = () =>
  screen
    .queryAllByText(/\d+ (of \d+ )?(photos?|selected)\b|No photos match/)
    .map((node) => node.textContent)

it.each([
  ['phone', 390],
  ['desktop', 1280],
])('shows no photo and no number until there is an answer, %s', async (_, width) => {
  const before = await ask(width)
  expect(screen.getByRole('heading', { name: 'Looking for photos that fit…' })).toBeInTheDocument()
  expect(shown()).toEqual([])
  expect(numbers()).toEqual([])

  answers[0](Response.json({ detail: 'The 5-hour limit is reached.' }, { status: 503 }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The 5-hour limit is reached.')
  expect(shown()).toEqual([])
  expect(numbers()).toEqual([])

  fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0])
  await waitFor(() => expect(answers).toHaveLength(2))
  expect(shown()).toEqual([])
  expect(lists.slice(before)).toEqual([])

  answers[1](Response.json({ photos: ['two'], searched: 3 }))
  await waitFor(() => expect(shown()).toHaveLength(1))
  expect(shown()[0]).toHaveAccessibleName('Open two.jpg')
})

it('restores project order after a ranked search that matched every photo', async () => {
  await ask(1280)
  answers[0](Response.json({ photos: ['three', 'one', 'two'], searched: 3 }))
  await waitFor(() => expect(shown()[0]).toHaveAccessibleName('Open three.jpg'))
  fireEvent.click(screen.getByRole('button', { name: /Remove filter: .*Women on a cliff/ }))
  await waitFor(() => expect(shown()[0]).toHaveAccessibleName('Open one.jpg'))
  expect(shown()[1]).toHaveAccessibleName('Open two.jpg')
  expect(shown()[2]).toHaveAccessibleName('Open three.jpg')
})

it.each([390, 1280])(
  'keeps ranked matches in order and excludes rejects at %s px',
  async (width) => {
    photos = [
      ...PHOTOS,
      ...Array.from({ length: 50 }, (_, i) => ({
        ...PHOTOS[0],
        id: 'later-' + i,
        original_filename: 'later-' + i + '.jpg',
        rejected: i === 12,
      })),
    ]
    await ask(width)
    answers[0](
      Response.json({ photos: ['later-49', 'missing', 'later-12', 'one'], searched: photos.length })
    )
    await waitFor(() => expect(shown()).toHaveLength(2))
    expect(shown()[0]).toHaveAccessibleName('Open later-49.jpg')
    expect(shown()[1]).toHaveAccessibleName('Open one.jpg')
  }
)

it('finds the right photo when a waiting upload moves to the end of the grid', async () => {
  photos = [
    { ...PHOTOS[0], id: 'waiting', original_filename: 'waiting.jpg', status: 'QUEUED' },
    ...PHOTOS,
    ...Array.from({ length: 10 }, (_, i) => ({
      ...PHOTOS[0],
      id: 'extra-' + i,
      original_filename: 'extra-' + i + '.jpg',
    })),
  ]
  await ask(1280)
  answers[0](Response.json({ photos: ['one'], searched: photos.length }))
  await waitFor(() => expect(shown()).toHaveLength(1))
  expect(shown()[0]).toHaveAccessibleName('Open one.jpg')
})
