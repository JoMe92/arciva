import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import type { AssetListItem } from '../../../shared/api/assets'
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

/** Three shots, each with a RAW file and a JPEG: two in May and one in June. */
const FILES = [0, 1, 2].flatMap((shot) =>
  (['JPEG', 'RAW'] as const).map((role) => {
    const other = role === 'RAW' ? 'JPEG' : 'RAW'
    return {
      id: `${role.toLowerCase()}-${shot}`,
      status: 'READY',
      original_filename: `IMG_${shot}.${role === 'RAW' ? 'CR3' : 'JPG'}`,
      taken_at: shot === 2 ? '2024-06-03T10:00:00' : `2024-05-1${shot}T10:00:00`,
      pair_id: `pair-${shot}`,
      pair_role: role,
      paired_asset_id: `${other.toLowerCase()}-${shot}`,
      paired_asset_type: other,
      stack_primary_asset_id: `raw-${shot}`,
      metadata_warnings: [],
      rating: 0,
      color_label: 'None',
      picked: false,
      rejected: false,
      is_preview: false,
    } as unknown as AssetListItem
  })
)
const MAY = ['jpeg-0', 'raw-0', 'jpeg-1', 'raw-1']

type Sent = { path: string; body: Record<string, unknown> }
let sent: Sent[]
let removed: Set<string>

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
const sentTo = (end: string) => sent.filter(({ path }) => path.endsWith(end))

function serve() {
  sent = []
  removed = new Set()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: path } = new URL(String(input), 'http://localhost')
      const body = init?.body ? JSON.parse(String(init.body)) : {}
      if (init?.method === 'POST') sent.push({ path, body })
      if (path.endsWith('/assets/changes'))
        return json({ until: 'now', complete: true, processing: 0, developing: 0, items: [] })
      if (path.endsWith('/assets:link'))
        return json({ linked: body.asset_ids.length, duplicates: 0, items: [] })
      if (path.endsWith('/projects/p/assets:remove')) {
        body.asset_ids.forEach((id: string) => removed.add(id))
        return json({ changed: body.asset_ids.length })
      }
      if (path.endsWith('/projects/p/assets:restore')) {
        body.asset_ids.forEach((id: string) => removed.delete(id))
        return json({ changed: body.asset_ids.length })
      }
      if (path.endsWith('/projects/p/assets'))
        return json(FILES.filter(({ id }) => !removed.has(id)))
      if (path.endsWith('/projects/p'))
        return json({ id: 'p', title: '2024', asset_count: 6, stack_pairs_enabled: true })
      if (path.endsWith('/settings/image-hub')) return json({ metadata_inheritance: 'always' })
      if (path.endsWith('/v1/projects'))
        return init?.method === 'POST'
          ? json({ id: 'new', title: body.title, asset_count: 0, preview_images: [] })
          : json([
              { id: 'p', title: '2024', asset_count: 6, preview_images: [] },
              { id: 'best', title: 'Best of', asset_count: 0, preview_images: [] },
            ])
      return new Response('{}', { status: 404 })
    })
  )
}

function Place() {
  return <output data-testid="place">{useLocation().pathname}</output>
}

function open() {
  serve()
  render(
    <ThemeProvider>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/projects/p']}>
          <Place />
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

const shown = () => within(screen.getByRole('group', { name: 'Active filters' }))
const tile = (shot: number) => screen.findByRole('button', { name: `Open IMG_${shot}.CR3` })
const chooseMay = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Months of 2024' }))
  fireEvent.click(screen.getByRole('button', { name: /^May/ }))
  expect(await shown().findByText('2 of 3 photos')).toBeInTheDocument()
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
  // Wide enough for the dates beside the photos.
  Object.assign(window, { innerWidth: 1600, innerHeight: 900 })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows the photos of a month and of a year', async () => {
  open()
  await chooseMay()
  expect(shown().getByText('May 2024')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open IMG_2.CR3' })).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: /^2024 ?3$/ }))
  expect(await tile(2)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^2024 ?3$/ })).toHaveAttribute('aria-current', 'date')

  // The chosen one again shows all photos.
  fireEvent.click(screen.getByRole('button', { name: /^2024 ?3$/ }))
  await waitFor(() => expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull())
})

it('moves the photos of a month into a new project, and takes that back', async () => {
  open()
  await chooseMay()
  fireEvent.keyDown(window, { key: 'a', ctrlKey: true })
  expect(await screen.findByText('2 of 2 selected')).toBeInTheDocument()
  fireEvent.contextMenu(await tile(0), { button: 2 })
  fireEvent.click(screen.getByRole('menuitem', { name: 'New project from 2 photos…' }))

  const dialog = within(await screen.findByRole('dialog', { name: 'New project' }))
  fireEvent.change(dialog.getByLabelText('Project name'), { target: { value: 'May' } })
  fireEvent.click(dialog.getByLabelText('Remove from “2024”'))
  fireEvent.click(dialog.getByRole('button', { name: 'Create project' }))
  expect(await dialog.findByText('2 photos moved to “May”.')).toBeInTheDocument()

  expect(sentTo('/v1/projects')[0].body).toMatchObject({ title: 'May' })
  // Both files of each shot, with the ratings and edits they have here.
  const [link] = sentTo('/projects/new/assets:link')
  expect([...(link.body.asset_ids as string[])].sort()).toEqual([...MAY].sort())
  expect(link.body.inheritance).toEqual(Object.fromEntries(MAY.map((id) => [id, 'p'])))
  expect([...(sentTo('/projects/p/assets:remove')[0].body.asset_ids as string[])].sort()).toEqual(
    [...MAY].sort()
  )

  fireEvent.click(dialog.getByRole('button', { name: 'Stay here' }))
  expect(screen.getByTestId('place')).toHaveTextContent('/projects/p')
  // Only June is left, and May is no date of the project any more.
  expect(await tile(2)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open IMG_0.CR3' })).toBeNull()

  expect(await screen.findByText('2 photos moved to “May”.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await tile(0)).toBeInTheDocument()
  expect(sentTo('/projects/p/assets:restore')).toHaveLength(1)
})

it('adds photos to another project and opens it', async () => {
  open()
  fireEvent.contextMenu(await tile(2), { button: 2 })
  fireEvent.click(screen.getByRole('menuitem', { name: 'Add this photo to project…' }))

  const dialog = within(await screen.findByRole('dialog', { name: 'Add to project' }))
  fireEvent.click(await dialog.findByRole('button', { name: /Best of/ }))
  expect(await dialog.findByText('1 photo added to “Best of”.')).toBeInTheDocument()
  expect(sentTo('/projects/best/assets:link')[0].body.asset_ids).toHaveLength(2)
  // The photos stay where they are.
  expect(sentTo('/assets:remove')).toHaveLength(0)

  fireEvent.click(dialog.getByRole('button', { name: 'Open project' }))
  await waitFor(() => expect(screen.getByTestId('place')).toHaveTextContent('/projects/best'))
})
