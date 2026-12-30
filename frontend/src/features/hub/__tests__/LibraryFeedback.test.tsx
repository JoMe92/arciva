import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ClientReview, FeedbackGallery } from '../../../shared/api/galleries'
import { libraryStartPath } from '../../../shared/api/hub'
import { useKeptView } from '../../../shared/hooks/useKeptView'
import { needsServerFor } from '../../../shared/library/abilities'
import { useLibraryFeedback } from '../LibraryFeedback'
import FeedbackLinks from '../components/FeedbackLinks'
import { buildFilters, createDefaultFilters, filtersOfAlbum, sameFilters } from '../utils'
import type { HubFilterState } from '../types'

const gallery: FeedbackGallery = {
  id: 'studio',
  title: 'Studio',
  visitors: [{ id: 8, name: 'Lea', earlier: false }],
  on_host: false,
  selection_new: false,
  feedback_revision: 10,
  feedback_checked_at: null,
}
const review: ClientReview = {
  gallery: gallery.id,
  visitor: 8,
  number: 2,
  chosen: false,
  stars: 1,
  open: 1,
  open_marked: 1,
  done: 0,
  done_marked: 0,
  version: 1,
  current_version: 2,
}
const server = vi.hoisted(() => ({
  available: true,
  fetch: vi.fn(),
  list: vi.fn(),
  projects: vi.fn(),
}))
vi.mock('../../../shared/api/galleries', () => ({
  fetchFeedbackGalleries: server.list,
  fetchAssetFeedback: (id: string) => server.fetch(id),
}))
vi.mock('../../../shared/api/projects', () => ({ listProjects: server.projects }))
vi.mock('../../../shared/library', () => ({ canDo: () => server.available }))

beforeEach(() => {
  server.available = true
  server.fetch.mockReset()
  server.list.mockReset().mockResolvedValue([gallery])
  server.projects.mockReset().mockResolvedValue([
    { id: 'p', title: 'Portfolio' },
    { id: 'd', title: 'Delivery' },
  ])
})

function Panel({ initial }: { initial?: HubFilterState['feedback'] }) {
  const [kept, readRef] = useKeptView<HubFilterState>('library')
  const [filters, set] = useState<HubFilterState>(
    kept ?? {
      ...createDefaultFilters(),
      feedback: initial,
      rating: initial ? 0 : 3,
    }
  )
  useEffect(() => {
    readRef.current = () => filters
  })
  const feedback = useLibraryFeedback(
    filters.feedback,
    (patch) => set({ ...filters, ...patch }),
    true
  )
  return (
    <>
      {feedback.panel}
      {feedback.chips.map(({ label, onRemove }) => (
        <button key={label} onClick={onRemove}>
          {label}
        </button>
      ))}
      <button onClick={() => feedback.changeMinimum(2)}>At least two</button>
      <output aria-label="Current filters">
        {feedback.blocked ? 'blocked' : JSON.stringify(buildFilters(filters, '') ?? {})}
      </output>
    </>
  )
}

function show(
  initial?: HubFilterState['feedback'],
  features = ['client-feedback'],
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  client.setQueryData(['server-features'], features)
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <Panel initial={initial} />
    </QueryClientProvider>
  )
  return { client, unmount }
}

const current = () =>
  JSON.parse(screen.getByRole('status', { name: 'Current filters' }).textContent!)
const choose = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } })

it('requires a named project for exact personal stars and keeps them separate from a minimum', async () => {
  show()
  fireEvent.click(screen.getByText('Client feedback'))
  await screen.findByRole('option', { name: 'Portfolio' })
  expect(screen.queryByRole('combobox', { name: 'My rating' })).toBeNull()
  choose('Client rating', '1')
  expect(current()).toEqual({ ratings: [3], feedback: { stars: 1 } })
  choose('Project for my rating', 'p')
  choose('My rating', '5')
  expect(current()).toEqual({ feedback: { mine: 5, project: 'p', stars: 1 } })
  expect(screen.getByRole('button', { name: /My rating in Portfolio/ })).toBeInTheDocument()
  choose('Project for my rating', 'd')
  expect(current().feedback.project).toBe('d')
  fireEvent.click(screen.getByRole('button', { name: 'At least two' }))
  expect(current()).toEqual({ ratings: [2], feedback: { stars: 1 } })
  fireEvent.click(screen.getByRole('button', { name: /Client rating/ }))
  expect(current()).toEqual({ ratings: [2] })
})

it('keeps the saved stars while waiting to learn whether the project still exists', async () => {
  let finish!: () => void
  server.projects.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = () => resolve([])
    })
  )
  const saved = { mine: 5, project: 'p', stars: 1 }
  show(saved)
  expect(screen.getByText('Loading the projects…')).toHaveAttribute('role', 'status')
  expect(screen.getByRole('button', { name: 'My rating · 5 ★' })).toBeVisible()
  expect(screen.queryByText('Unavailable project')).toBeNull()
  expect(current()).toEqual({ feedback: saved })

  finish()
  expect(await screen.findByRole('option', { name: 'Unavailable project' })).toBeDisabled()
  expect(screen.queryByText('Loading the projects…')).toBeNull()
  expect(current()).toEqual({ feedback: saved })
  fireEvent.click(screen.getByRole('button', { name: /My rating in Unavailable project/ }))
  expect(current()).toEqual({ feedback: { stars: 1 } })
})

it('preserves the album on restore, including zero for any rating and a missing visitor', async () => {
  const feedback = { gallery: 'studio', visitor: 9, stars: 0, mine: 5, project: 'p' }
  const filters = buildFilters(filtersOfAlbum({ feedback }), '')
  const query = new URL(libraryStartPath(filters), 'https://test').searchParams
  expect(JSON.parse(query.get('filters')!)).toEqual({ feedback })
  expect(needsServerFor(filters)).toBe(true)
  expect(sameFilters(filters, { feedback: { chosen: false, marked: false, ...feedback } })).toBe(
    true
  )
  expect(sameFilters(filters, { feedback: { ...feedback, project: 'd' } })).toBe(false)
  expect(sameFilters(filters, { feedback: { ...feedback, stars: undefined } })).toBe(false)
  show(feedback)
  expect(await screen.findByRole('option', { name: 'Visitor unavailable' })).toBeDisabled()
  expect(current().feedback.visitor).toBe(9)
  fireEvent.click(screen.getByRole('button', { name: 'Gallery · Studio' }))
  expect(current()).toEqual({ feedback: { stars: 0, mine: 5, project: 'p' } })
})

it.each([true, false])(
  'prevents a restored album from broadening without server support (%s)',
  (available) => {
    server.available = available
    show({ stars: 1 }, available ? [] : ['client-feedback'])
    expect(screen.getByRole('status')).toHaveTextContent('blocked')
    expect(screen.queryByText('Client feedback')).toBeNull()
  }
)

it('keeps the saved scope when offline and retries without losing the comparison', async () => {
  server.list.mockRejectedValueOnce(new Error('Offline'))
  const saved = { gallery: 'studio', stars: 1, mine: 5, project: 'p' }
  show(saved)
  expect(await screen.findByRole('alert')).toHaveTextContent('Offline')
  expect(current()).toEqual({ feedback: saved })
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('button', { name: 'Gallery · Studio' })).toBeVisible()
  expect(current()).toEqual({ feedback: saved })
})

it('restores a visit within one session and forgets the filters when sign-out clears the cache', async () => {
  const saved = { gallery: 'studio', stars: 0, visitor: 8 }
  const { client, unmount } = show(saved)
  await screen.findByRole('button', { name: 'Gallery · Studio' })
  unmount()
  const again = show(undefined, undefined, client)
  expect(current()).toEqual({ feedback: saved })
  again.unmount()
  client.clear()
  show(undefined, undefined, client)
  expect(current().feedback).toBeUndefined()
  expect(screen.queryByRole('button', { name: 'Gallery · Studio' })).toBeNull()
})

function Destination() {
  const location = useLocation()
  return <output aria-label="Current filters">{JSON.stringify(location.state)}</output>
}

it('links to the matching file and visitor, including feedback on a photo without a project', async () => {
  server.fetch.mockImplementation(async (id: string) => [
    {
      asset_id: id,
      reviews: id === 'raw' ? [{ ...review, stars: 3 }] : [review],
    },
  ])
  const criteria = { stars: 1, marked: true }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FeedbackLinks ids={['jpeg', 'raw']} criteria={criteria} galleries={[gallery]} />
        <Destination />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const link = await screen.findByRole('link', { name: /Studio · Lea/ })
  expect(link).toHaveTextContent('Photo version 1 · now 2')
  expect(link).toHaveAttribute('href', '/galleries/studio')
  expect(screen.getAllByRole('link')).toHaveLength(1)
  fireEvent.click(link)
  expect(current()).toEqual({
    photo: 'jpeg',
    feedback: { ...criteria, gallery: 'studio', visitor: 8 },
  })
})
