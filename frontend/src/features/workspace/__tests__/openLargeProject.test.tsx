import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import { FIRST_PHOTOS, type AssetListItem } from '../../../shared/api/assets'
import { openOutbox, outboxState } from '../../../shared/saving/outbox'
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

const TOTAL = 10_900

/** Files of the project: every shot has a RAW file and a JPEG. */
const files = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const raw = index % 2 === 1
    const shot = Math.floor(index / 2)
    return {
      id: `${raw ? 'raw' : 'jpeg'}-${shot}`,
      status: 'READY',
      original_filename: `IMG_${shot}.${raw ? 'CR3' : 'JPG'}`,
      taken_at: `2024-05-${String(28 - (shot % 28)).padStart(2, '0')}T10:00:00`,
      pair_id: `pair-${shot}`,
      pair_role: raw ? 'RAW' : 'JPEG',
      paired_asset_id: `${raw ? 'jpeg' : 'raw'}-${shot}`,
      paired_asset_type: raw ? 'JPEG' : 'RAW',
      stack_primary_asset_id: `raw-${shot}`,
      metadata_warnings: [],
      rating: 0,
      color_label: 'None',
      picked: false,
      rejected: false,
      is_preview: false,
    } as unknown as AssetListItem
  })

type Answer = (items: AssetListItem[]) => void
let first: Answer
let complete: Answer
let fail: () => void

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

function serve(assetCount: number) {
  const later = () => {
    let answer!: (response: Response) => void
    const promise = new Promise<Response>((resolve) => (answer = resolve))
    return { promise, answer }
  }
  const start = later()
  const rest = later()
  first = (items) => start.answer(json(items))
  complete = (items) => rest.answer(json(items))
  fail = () => start.answer(new Response('', { status: 503 }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname.endsWith('/assets/changes'))
        return json({
          until: 'now',
          complete: true,
          processing: 0,
          developing: 0,
          total: assetCount,
          items: [],
        })
      if (url.pathname.endsWith('/interactions:apply')) {
        const { asset_ids, ...marks } = JSON.parse(String(init?.body))
        const saved = files(assetCount).filter(({ id }) => asset_ids.includes(id))
        return json({ items: saved.map((item) => ({ ...item, ...marks })) })
      }
      if (url.pathname.endsWith('/projects/p/assets'))
        return (url.searchParams.has('limit') ? start : rest).promise.then((r) => r.clone())
      if (url.pathname.endsWith('/projects/p'))
        return json({
          id: 'p',
          title: 'Norway',
          asset_count: assetCount,
          stack_pairs_enabled: true,
        })
      return new Response('{}', { status: 404 })
    })
  )
}

function open(address = '/projects/p') {
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[address]}>
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

const EMPTY = 'No photos in this project yet'
const setPhone = (phone: boolean) => {
  Object.assign(window, { innerWidth: phone ? 390 : 1280, innerHeight: 844 })
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  setPhone(false)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

for (const phone of [false, true]) {
  it(`never says that a project is empty while it loads, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    serve(TOTAL)
    open()
    expect(screen.getByTestId('photos-loading')).toBeInTheDocument()
    expect(await screen.findByText('Loading photos…')).toBeInTheDocument()
    expect(screen.queryByText(EMPTY)).toBeNull()

    await act(async () => first(files(FIRST_PHOTOS)))
    expect(await screen.findByText('200 of 10,900 files loaded…')).toBeInTheDocument()
    expect(screen.queryByTestId('photos-loading')).toBeNull()
    expect(
      await screen.findByText(phone ? '100 photos so far' : /of 100 so far/)
    ).toBeInTheDocument()

    await act(async () => complete(files(600)))
    await waitFor(() => expect(screen.queryByText(/so far|files loaded/)).toBeNull())
    expect(screen.getByText(phone ? '300 photos' : /of 300/)).toBeInTheDocument()
  })
}

it('offers the import in a project that is really empty', async () => {
  serve(0)
  open()
  expect(screen.queryByText(EMPTY)).toBeNull()
  await act(async () => first([]))
  expect(await screen.findByText(EMPTY)).toBeInTheDocument()
  expect(screen.queryByTestId('photos-loading')).toBeNull()
})

it('does not call a project empty that could not be loaded', async () => {
  serve(TOTAL)
  open()
  await act(async () => fail())
  expect(await screen.findByText('The photos could not be loaded.')).toBeInTheDocument()
  expect(screen.queryByText(EMPTY)).toBeNull()
})

it('selects all photos only when all are known', async () => {
  serve(TOTAL)
  open()
  await act(async () => first(files(FIRST_PHOTOS)))
  await screen.findByText(/of 100 so far/)
  fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
  expect(await screen.findByText(/Not all photos are loaded yet/)).toBeInTheDocument()
  expect(screen.queryByText(/100 of 100/)).toBeNull()

  await act(async () => complete(files(600)))
  await screen.findByText(/of 300/)
  fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
  expect(await screen.findByText('300 of 300 selected')).toBeInTheDocument()
})

it('keeps a rating that was saved while the complete list was on its way', async () => {
  openOutbox('user')
  serve(600)
  open()
  await act(async () => first(files(FIRST_PHOTOS)))
  await screen.findByText(/of 100 so far/)
  fireEvent.click(screen.getAllByRole('button', { name: /^Select IMG_/ })[0])
  fireEvent.keyDown(window, { key: '4' })
  await screen.findAllByLabelText('4 stars')
  await waitFor(() => expect(outboxState()).toMatchObject({ waiting: 0, sending: false }))

  // The server wrote this list before it got the rating.
  await act(async () => complete(files(600)))
  await screen.findByText(/of 300/)
  expect(screen.getAllByLabelText('4 stars').length).toBeGreaterThan(0)
  openOutbox(null)
})

it('keeps the chosen day until its photos have come', async () => {
  serve(TOTAL)
  open('/projects/p?year=2023&month=01&day=02')
  await act(async () => first(files(FIRST_PHOTOS)))
  const active = await screen.findByRole('group', { name: 'Active filters' })
  expect(within(active).getByText('0 of 100 photos so far')).toBeInTheDocument()
  expect(screen.getByText('No matches so far')).toBeInTheDocument()
  expect(screen.getByText('Only the photos loaded so far')).toBeInTheDocument()

  const [jpeg, raw, ...others] = files(600)
  const day = { taken_at: '2023-01-02T10:00:00' }
  await act(async () => complete([...others, { ...jpeg, ...day }, { ...raw, ...day }]))
  expect(await within(active).findByText('1 of 300 photos')).toBeInTheDocument()
})
