import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import ProjectWorkspace, { mapAssetToPhoto } from '../ProjectWorkspace'
import * as grid from '../../../shared/api/gridImages'
import * as changes from '../photoChanges'
import * as payload from '../edits/payload'
import { FIRST_PHOTOS, type AssetListItem } from '../../../shared/api/assets'
import { openOutbox, outboxState } from '../../../shared/saving/outbox'
import { listenForBack } from '../../../shared/back'
import { ThemeProvider } from '../../../shared/theme'
import { forgetGaps, noteGap } from '../../../shared/serverGaps'
import { forgetImport, startImport } from '../../hub/importPhotos'

const logout = vi.hoisted(() => vi.fn())
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout }),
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

function serve(
  assetCount: number,
  onSave: Partial<AssetListItem> = {},
  gallery?: (url: URL, init?: RequestInit) => Response | undefined
) {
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
      const response = gallery?.(url, init)
      if (response) return response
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
        return json({ items: saved.map((item) => ({ ...item, ...marks, ...onSave })) })
      }
      if (url.pathname.endsWith('/projects/p/assets'))
        return (url.searchParams.has('limit') ? start : rest).promise.then((r) => r.clone())
      if (url.pathname.endsWith('/creations')) return json([])
      if (url.pathname.endsWith('/projects/p'))
        return json({
          id: 'p',
          title: 'Norway',
          asset_count: assetCount,
          stack_pairs_enabled: true,
        })
      // Nothing arrives while a test looks.
      if (url.pathname.endsWith('/uploads/begin')) return new Promise<Response>(() => {})
      return new Response('{}', { status: 404 })
    })
  )
}

let browserBack = () => {}
function BrowserButtons() {
  const navigate = useNavigate()
  useEffect(() => {
    browserBack = () => void navigate(-1)
  })
  return null
}

function open(
  address: string | { pathname: string; state: unknown } = '/projects/p',
  photo?: string
) {
  const initial =
    typeof address === 'string' && photo ? { pathname: address, state: { photo } } : address
  return render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[initial]}>
          <BrowserButtons />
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
  Element.prototype.scrollTo ??= () => {}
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

it('keeps the previous grid choices for a partial update and replaces them together', () => {
  const [file] = files(1)
  const first = mapAssetToPhoto({ ...file, thumb_url: '/s', grid_url: '/l' })
  const partial = mapAssetToPhoto({ ...file, thumb_url: '/new' }, first)
  expect(partial.gridImages).toBe(first.gridImages)
  const next = mapAssetToPhoto({ ...file, medium_url: '/m', grid_url: '/new-l' }, partial)
  expect(grid.gridSrcSet(next.gridImages!)).toMatch(/\/m 512w, .*\/new-l 1024w$/)
})

for (const phone of [false, true]) {
  it(`formats preview choices only for mounted tiles, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    const format = vi.spyOn(grid, 'gridSrcSet')
    const items = files(4000).map((file) => ({
      ...file,
      thumb_url: `/${file.id}/small`,
      grid_url: `/${file.id}/large`,
    }))
    serve(items.length)
    open()
    await act(async () => first(items.slice(0, FIRST_PHOTOS)))
    await screen.findByText(phone ? '100 photos so far' : /of 100 so far/)
    await act(async () => complete(items))
    await waitFor(() => expect(screen.queryByText(/so far/)).toBeNull())
    expect(format).toHaveBeenCalled()
    expect(format.mock.calls.length).toBeLessThan(items.length / 2)
    expect(format.mock.results.some(({ value }) => value?.includes('/large 1024w'))).toBe(true)
  })

  it(`opens the exact shot from the library after it loads, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    serve(TOTAL)
    open('/projects/p', phone ? 'jpeg-150' : 'raw-150')
    await act(async () => first(files(FIRST_PHOTOS)))
    await screen.findByText(phone ? '100 photos so far' : /of 100 so far/)

    const all = files(302)
    all[301].rejected = true
    await act(async () => complete(all))
    expect((await screen.findAllByText(/151 of 151/))[0]).toBeInTheDocument()
  })

  it(`never says that a project is empty while it loads, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    serve(TOTAL)
    open()
    expect(screen.getByTestId('photos-loading')).toBeInTheDocument()
    expect(await screen.findByText('Loading photos…')).toBeInTheDocument()
    expect(screen.queryByText(EMPTY)).toBeNull()

    await act(async () => first(files(FIRST_PHOTOS)))
    expect(await screen.findByText('200 of 10,900 files loaded…')).toBeInTheDocument()
    const bar = screen.getByRole('progressbar', { name: 'Loading photos…' })
    expect(bar).toHaveAttribute('max', String(TOTAL))
    expect(bar).toHaveAttribute('value', String(FIRST_PHOTOS))
    expect(screen.queryByTestId('photos-loading')).toBeNull()
    expect(
      await screen.findByText(phone ? '100 photos so far' : /of 100 so far/)
    ).toBeInTheDocument()

    await act(async () => complete(files(600)))
    await waitFor(() => expect(screen.queryByText(/so far|files loaded/)).toBeNull())
    expect(bar).not.toBeInTheDocument()
    expect(screen.getByText(phone ? '300 photos' : /of 300/)).toBeInTheDocument()
  })
}

it('expands edits for the grid window and a distant photo only when opened', async () => {
  const count = 50_000
  const items = files(count)
  for (let index = 4; index < count; index += 5) {
    items[index].metadata_state = {
      edits: { quick_fix: { exposure: { exposure: index === count - 1 ? -1 : 1 } } },
    }
  }
  const convert = vi.spyOn(payload, 'quickFixStateFromApi')
  const conversions = () => convert.mock.calls.filter(([edits]) => edits != null).length
  serve(count)
  open()
  await act(async () => first(items.slice(0, FIRST_PHOTOS)))
  await screen.findByText(/of 100 so far/)
  const firstPage = conversions()
  await act(async () => complete(items))
  await waitFor(() => expect(screen.queryByText(/files loaded/)).toBeNull())
  expect(screen.getAllByText(/of 25,?000/).length).toBeGreaterThan(0)
  expect(firstPage).toBeGreaterThan(0)
  expect(conversions()).toBe(firstPage)
  expect(conversions()).toBeLessThan(128)
  const last = { exposure: { exposure: -1 } }
  expect(convert).not.toHaveBeenCalledWith(last)
  fireEvent.keyDown(window, { key: 'End' })
  expect((await screen.findAllByText(/25,?000 of 25,?000/)).length).toBeGreaterThan(0)
  expect(convert).toHaveBeenCalledWith(last)
  expect(conversions()).toBeLessThan(256)
})

it.each([true, false])(
  'says that it counts only the photos of this phone, phone: %s',
  async (phone) => {
    setPhone(phone)
    serve(600)
    noteGap('project p', true)
    open()
    await act(async () => first(files(20)))
    expect(
      await screen.findByText(phone ? '10 photos on this phone' : /of 10 on this phone/)
    ).toBeInTheDocument()
    act(forgetGaps)
    expect(screen.queryByText(/on this phone$/)).toBeNull()
  }
)

it('offers the import in a project that is really empty', async () => {
  serve(0)
  open()
  expect(screen.queryByText(EMPTY)).toBeNull()
  await act(async () => first([]))
  expect(await screen.findByText(EMPTY)).toBeInTheDocument()
  expect(screen.queryByTestId('photos-loading')).toBeNull()
})

it('shows an import into an empty project once it is known to be empty', async () => {
  serve(0)
  open()
  await act(async () => startImport([new File(['a'], 'a.jpg')], new QueryClient(), 'p'))
  expect(screen.getByTestId('photos-loading')).toBeInTheDocument()
  await act(async () => first([]))
  expect(await screen.findByRole('heading', { name: 'Importing 1 photo' })).toBeInTheDocument()
  expect(screen.queryByTestId('photos-loading')).toBeNull()
  expect(screen.queryByText(EMPTY)).toBeNull()
  await act(async () => forgetImport())
})

it('does not call a project empty that could not be loaded', async () => {
  serve(TOTAL)
  open()
  await act(async () => fail())
  expect(await screen.findByText(/The photos could not be loaded\./)).toBeInTheDocument()
  expect(screen.queryByText(EMPTY)).toBeNull()
})

it('says that a project is not on this phone if the connection is gone', async () => {
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  const connection = (connected: boolean) =>
    window.dispatchEvent(Object.assign(new Event('arciva:connection'), { connected }))
  serve(TOTAL)
  open()
  act(() => void connection(false))
  try {
    await act(async () => fail())
    expect(await screen.findByText('Not on this phone')).toBeInTheDocument()
    expect(screen.queryByText(/did not answer as expected/)).toBeNull()
    // Nothing is on its way any more.
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).toBeNull()
    expect(screen.queryByText(EMPTY)).toBeNull()
  } finally {
    act(() => void connection(true))
  }
})

it('offers to try again when nothing could be loaded', async () => {
  serve(TOTAL)
  const fetch = vi.mocked(globalThis.fetch)
  open()
  await act(async () => fail())
  const lists = () => fetch.mock.calls.filter(([url]) => /\/assets\?/.test(String(url))).length
  const before = lists()
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(lists()).toBeGreaterThan(before))
})

for (const status of [404, 422]) {
  it(`says that a project does not exist, ${status}`, async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"detail":"project not found"}', { status }))
    )
    const id = '3f0c8a52-0000-4000-8000-000000000000'
    open(`/projects/${id}`)
    expect(await screen.findByText('This project does not exist')).toBeInTheDocument()
    expect(screen.queryByText(EMPTY)).toBeNull()
    expect(screen.queryByText('Loading project details…')).toBeNull()
    expect(document.body.textContent).not.toContain(id)
    expect(document.title).not.toContain(id)
    expect(screen.getByRole('button', { name: 'Go to the projects' })).toBeInTheDocument()
  })
}

it('does not show the ID of a project while its name is not known', async () => {
  const id = '3f0c8a52-0000-4000-8000-000000000000'
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {}))
  )
  open(`/projects/${id}`)
  expect(await screen.findByText('Loading photos…')).toBeInTheDocument()
  expect(document.body.textContent).not.toContain(id)
  expect(document.title).not.toContain(id)
})

it('selects all photos only when all are known', async () => {
  serve(TOTAL)
  open()
  await act(async () => first(files(FIRST_PHOTOS)))
  await screen.findByText(/of 100 so far/)
  fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
  expect(await screen.findByText(/Not all photos are loaded yet/)).toBeInTheDocument()
  expect(screen.queryByText('100 selected')).toBeNull()

  await act(async () => complete(files(600)))
  await screen.findByText(/of 300/)
  fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
  expect(await screen.findByText('300 selected')).toBeInTheDocument()
})

it('keeps a rating that was saved while the complete list was on its way', async () => {
  openOutbox('user')
  serve(600)
  open()
  await act(async () => first(files(FIRST_PHOTOS)))
  await screen.findByText(/of 100 so far/)
  fireEvent.click(screen.getAllByRole('button', { name: /^Select IMG_/ })[0])
  const group = vi.spyOn(changes, 'stackPairs')
  fireEvent.keyDown(window, { key: '4' })
  await screen.findAllByLabelText('4 stars')
  await waitFor(() => expect(outboxState()).toMatchObject({ waiting: 0, sending: false }))

  // The local rating changes the grid once. Its confirmation adds nothing.
  expect(group).toHaveBeenCalledTimes(1)

  // The server wrote this list before it got the rating.
  await act(async () => complete(files(600)))
  await screen.findByText(/of 300/)
  expect(screen.getAllByLabelText('4 stars').length).toBeGreaterThan(0)
  openOutbox(null)
})

it('updates the calendar when a rating confirmation also changes the capture date', async () => {
  await openOutbox('user')
  try {
    serve(600, { taken_at: '2023-01-02T10:00:00' })
    open()
    await act(async () => first(files(FIRST_PHOTOS)))
    await screen.findByText(/of 100 so far/)
    expect(screen.queryByText('2023')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /^Select IMG_/ })[0])
    fireEvent.keyDown(window, { key: '4' })
    expect(await screen.findByText('2023')).toBeInTheDocument()
    expect(screen.getAllByLabelText('4 stars').length).toBeGreaterThan(0)
  } finally {
    await act(() => openOutbox(null))
  }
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

it('counts photos and not files in the dates', async () => {
  serve(TOTAL)
  open()
  await act(async () => first(files(FIRST_PHOTOS)))
  const year = () => screen.getByText('2024').closest('button')!.parentElement!
  await waitFor(() => expect(year()).toHaveTextContent(/^2024100$/))
  await act(async () => complete(files(600)))
  await waitFor(() => expect(year()).toHaveTextContent(/^2024300$/))
})

for (const phone of [false, true]) {
  it(`returns to Filters after clearing a day with no matches, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    serve(TOTAL)
    open('/projects/p?year=2023&month=01&day=02')
    await act(async () => first(files(FIRST_PHOTOS)))
    const reset = await screen.findByRole('button', { name: 'Clear filters' })
    reset.focus()
    fireEvent.click(reset)
    expect(await screen.findByRole('button', { name: 'Filters' })).toHaveFocus()
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
  })

  it(`says that a filter only knows a part of the photos, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    serve(TOTAL)
    open()
    await act(async () => first(files(FIRST_PHOTOS)))
    await screen.findByText('200 of 10,900 files loaded…')
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'At least 4 stars' }))
    expect(await screen.findByText('No matches so far')).toBeInTheDocument()
    expect(screen.getByText(/^Not all photos are loaded yet/)).toBeInTheDocument()
    expect(screen.getByText('0 of 100 photos so far')).toBeInTheDocument()

    // Three of the photos that come later have stars, each with its RAW file.
    const all = files(600).map((item, index) => (index < 594 ? item : { ...item, rating: 5 }))
    await act(async () => complete(all))
    expect(await screen.findByText('3 of 300 photos')).toBeInTheDocument()
    expect(screen.queryByText(/so far|Not all photos/)).toBeNull()
  })
}

for (const phone of [false, true]) {
  it(`offers the dates along the grid only when all are known, ${phone ? 'phone' : 'desktop'}`, async () => {
    setPhone(phone)
    // The test browser has no layout, and a grid that fits on the screen needs no handle.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(768)
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(51_200)
    const handle = () => screen.queryByRole('slider', { name: 'Go to date' })
    serve(TOTAL)
    open()
    await act(async () => first(files(FIRST_PHOTOS)))
    await screen.findByText('200 of 10,900 files loaded…')
    const grid = () => screen.getAllByRole('button', { name: /IMG_/ })[0].closest('.grid')!
    act(() => void fireEvent.scroll(grid().parentElement!))
    expect(handle()).toBeNull()

    await act(async () => complete(files(600)))
    await waitFor(() => expect(screen.queryByText(/files loaded/)).toBeNull())
    act(() => void fireEvent.scroll(grid().parentElement!))
    await waitFor(() => expect(handle()).not.toBeNull())
  })
}

it('ends its requests when it is left, however often it is opened', async () => {
  const running = new Set<number>()
  let most = 0
  let requests = 0
  const ended: number[] = []
  serve(TOTAL)
  const answer = fetch
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost')
      const { signal } = init ?? {}
      const isList = url.pathname.endsWith('/projects/p/assets')
      if (!isList || url.searchParams.has('limit')) return answer(input, init)
      const request = ++requests
      running.add(request)
      most = Math.max(most, running.size)
      return new Promise<Response>((_, reject) => {
        signal?.addEventListener('abort', () => {
          running.delete(request)
          ended.push(request)
          reject(new DOMException('ended', 'AbortError'))
        })
      })
    })
  )
  first(files(FIRST_PHOTOS))
  for (let visit = 1; visit <= 3; visit += 1) {
    const page = open()
    await screen.findByText('200 of 10,900 files loaded…')
    await waitFor(() => expect(running.size).toBe(1))
    page.unmount()
    expect(ended).toHaveLength(visit)
  }
  expect([most, running.size]).toEqual([1, 0])
  // Leaving is no error.
  expect(vi.mocked(console.error).mock.calls.flat().map(String).join()).not.toContain('ended')
})

it('says when the log out failed', async () => {
  serve(0)
  logout.mockRejectedValueOnce(new Error('No connection.'))
  open()
  await act(async () => {
    first([])
    complete([])
  })
  fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))
  expect(await screen.findByText('Could not log out. No connection.')).toBeVisible()
})

listenForBack()
it('crops a photo on a phone that was not opened in the grid before', async () => {
  setPhone(true)
  serve(2)
  open()
  await act(async () => first(files(2)))
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Crop' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Crop photo' }))
  expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument()
  // The controls are where they were, and so are the parts of the edits.
  expect(screen.getByLabelText('Aspect ratio')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Light' })).toBeInTheDocument()

  // Back ends the crop, and does not leave the photo.
  const back = new Event('arciva:back', { cancelable: true })
  act(() => void window.dispatchEvent(back))
  expect(back.defaultPrevented).toBe(true)
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Done' })).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Crop photo' }))
  expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument()

  // The browser of a phone goes back to the photos, and nothing of the frame is left.
  await act(async () => browserBack())
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  expect(await screen.findByRole('button', { name: 'Crop photo' })).toBeInTheDocument()
})

it.each([false, true])(
  'keeps the matched JPEG and draft open after finishing its last request, phone: %s',
  async (phone) => {
    setPhone(phone)
    let done = false
    let offline = false
    const visitor = { id: 11, name: 'Lea', earlier: false }
    serve(2, {}, (url, init) => {
      const review = {
        gallery: 'studio',
        visitor: 11,
        number: 1,
        stars: 1,
        chosen: false,
        open: done ? 0 : 1,
        done: done ? 1 : 0,
        open_marked: 0,
        done_marked: 0,
        version: 1,
        current_version: 2,
      }
      const gallery = {
        id: 'studio',
        title: 'Studio',
        visitors: [visitor],
        published: true,
        feedback_revision: 1,
      }
      if (url.pathname.endsWith('/features')) return json({ features: ['client-feedback'] })
      if (url.pathname.endsWith('/galleries/feedback/list')) return json([gallery])
      if (url.pathname.endsWith('/galleries/project/p')) {
        if (offline) return new Response('{}', { status: 503 })
        return json([
          {
            asset_id: 'jpeg-0',
            galleries: ['studio'],
            chosen: false,
            open_comments: review.open,
            reviews: [review],
          },
        ])
      }
      if (url.pathname.endsWith('/galleries/studio/comments/10')) {
        done = JSON.parse(String(init?.body)).done
        return json({})
      }
      if (url.pathname.endsWith('/galleries/studio'))
        return json({
          ...gallery,
          photos: [{ number: 1, asset_id: 'jpeg-0', version: 2, reviews: [review] }],
          comments: [
            {
              id: 10,
              number: 1,
              name: 'Lea',
              visitor_id: 11,
              created_at: '2026-12-24T11:00:00Z',
              version: 1,
              by_owner: false,
              text: 'Lighten the shadows',
              done,
              shape: null,
            },
          ],
        })
    })
    open({
      pathname: '/projects/p',
      state: {
        photo: 'jpeg-0',
        feedback: { gallery: 'studio', visitor: 11, stars: 1, mine: 5, comment: 'open' },
      },
    })
    const items = files(2)
    await act(async () => first([{ ...items[0], rating: 5 }, items[1]]))
    expect(await screen.findByText('Lighten the shadows')).toBeVisible()
    expect(screen.getAllByText('Photo version 1 · now 2')).toHaveLength(2)
    const reply = screen.getByRole('textbox', { name: 'Answer about this photo' })
    fireEvent.change(reply, { target: { value: 'I will check' } })
    offline = true
    fireEvent.click(screen.getByText('Mark as done'))
    const stale = await screen.findByText(
      'Client feedback may be out of date. The last results are still shown.'
    )
    expect(stale).toBeVisible()
    expect(reply).toHaveValue('I will check')
    offline = false
    const retry = within(stale.closest('[role="alert"]')!).getByRole('button', {
      name: 'Try again',
    })
    await waitFor(() => expect(retry).toBeEnabled())
    fireEvent.click(retry)
    expect(await screen.findByText('This photo no longer matches the filter.')).toBeVisible()
    expect(reply).toBeVisible()
    expect(reply).toHaveValue('I will check')
    const reopen = await screen.findByText('Not done yet')
    await waitFor(() => expect(reopen).toBeEnabled())
    fireEvent.click(reopen)
    await waitFor(() =>
      expect(screen.queryByText('This photo no longer matches the filter.')).toBeNull()
    )
    expect(reply).toHaveValue('I will check')
    expect(screen.getByText('Mark as done')).toBeVisible()
  }
)
