import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import * as api from '../../../shared/api/galleries'
import { shownStars } from '../../ai/suggestions'
import { activeFilters } from '../activeFilters'
import { withFeedback, filterByClient } from '../clientFeedback'
import { useClientRequests } from '../components/ClientRequests'
import { GridView } from '../components/Views'
import type { Photo, WorkspaceFilterControls } from '../types'

vi.mock('../../../shared/api/galleries', async (original) => ({
  ...(await original<object>()),
  fetchGallery: vi.fn(),
  finishComment: vi.fn(async () => undefined),
  answerInGallery: vi.fn(async () => undefined),
}))

const photo = { id: 'a', name: 'a.jpg', tag: 'None', type: 'JPEG', status: 'READY' } as Photo
const feedback = [
  { asset_id: 'a', galleries: ['first', 'second'], chosen: false, open_comments: 2 },
  { asset_id: 'b', galleries: ['first'], chosen: true, open_comments: 0 },
]

it('combines both files of a pair without changing the picks of the photographer', () => {
  const [a, b] = withFeedback([photo, { ...photo, id: 'b' }], feedback)
  const [pair] = withFeedback([{ ...photo, isStacked: true, pairedAssetId: 'b' }], feedback)
  const matching = (filter: api.ClientFilter) =>
    filterByClient([a, b, pair], [a, b], feedback, filter).map((file) => file.id)
  expect(matching({ comment: 'open' })).toEqual(['a', 'a'])
  expect(matching({ chosen: true })).toEqual(['b', 'b'])
  expect(matching({ comment: 'any' })).toEqual(['a', 'b', 'a'])
  expect(matching({ comment: 'open', chosen: true })).toEqual([])
  expect(pair.feedback?.galleries).toEqual(['first', 'second'])
  expect(pair.picked).toBe(photo.picked)
  const change = vi.fn()
  const filters = activeFilters({
    finder: { search: '' },
    clients: { filter: { comment: 'open' }, galleries: [], change },
    filterColor: 'Any',
    showJPEG: true,
    showRAW: true,
    showVideos: true,
    showExports: true,
    hideRejected: true,
  } as unknown as WorkspaceFilterControls)
  expect(filters.map((f) => f.label)).toEqual(['Open requests'])
  filters[0].onRemove()
  expect(change).toHaveBeenCalledWith({ comment: undefined })
})

it.each([true, false])('marks only open requests in the grid, compact: %s', (compact) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GridView
        compact={compact}
        items={withFeedback(
          [
            { ...photo, rating: 4 },
            { ...photo, id: 'b', name: 'b.jpg' },
          ],
          feedback
        )}
        size={120}
        onOpen={vi.fn()}
      />
    </QueryClientProvider>
  )
  expect(screen.getByRole('button', { name: /a.jpg, Open requests \(2\)/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /a\.jpg, Open requests/ })).toHaveAccessibleDescription(
    '4 stars'
  )
  expect(screen.getByRole('button', { name: 'Open b.jpg' })).toBeInTheDocument()
})

const [withRequests] = withFeedback([photo], feedback)
function Editor() {
  const requests = useClientRequests(withRequests, null, 1.5)!
  return (
    <>
      {requests.panel}
      {requests.overlay?.(600, 400)}
    </>
  )
}

it('keeps marks, replies and done actions apart across galleries with the same comment id', async () => {
  const fetch = vi.mocked(api.fetchGallery).mockClear()
  fetch.mockImplementation(async (id) => {
    const number = id === 'first' ? 2 : 7
    const comment = {
      id: 1,
      name: 'Anna',
      by_owner: false,
      created_at: '2026-12-24T11:00:00Z',
      number,
      shape: { kind: 'point', points: [[0.25, 0.5]] },
      frame: { turn: 0 },
      done: false,
      text: 'Remove the wire',
    }
    return {
      id,
      title: id,
      published: true,
      photos: [{ number, asset_id: 'a' }],
      comments: [comment, { ...comment, id: 2, number: null, text: 'Not about the photo' }],
    } as api.GalleryDetail
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Editor />
    </QueryClientProvider>
  )
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Open requests (2)'))
  const second = within((await screen.findByText('second')).closest('section')!)
  expect(screen.queryByText('Not about the photo')).toBeNull()
  expect(screen.getAllByLabelText(/^Marked place/)).toHaveLength(2)
  fireEvent.click(screen.getByLabelText('Hide marked places'))
  expect(screen.queryByTestId('shapes')).toBeNull()
  fireEvent.click(second.getByLabelText('Show place 2'))
  expect(screen.getByLabelText('Marked place 2')).toBeInTheDocument()
  const reply = second.getByRole('textbox')
  vi.mocked(api.answerInGallery).mockRejectedValueOnce(new Error('Offline'))
  fireEvent.change(reply, { target: { value: 'Will do' } })
  fireEvent.click(second.getByText('Send comment'))
  expect(await second.findByText('Offline')).toBeInTheDocument()
  expect(reply).toHaveValue('Will do')
  fireEvent.click(second.getByText('Send comment'))
  await waitFor(() => expect(reply).toHaveValue(''))
  expect(api.answerInGallery).toHaveBeenCalledWith('second', 7, 'Will do')
  fireEvent.click(second.getByText('Mark as done'))
  await waitFor(() => expect(api.finishComment).toHaveBeenCalledWith('second', 1, true))
})

it('retries only the gallery that failed to load', async () => {
  const fetch = vi.mocked(api.fetchGallery).mockClear()
  fetch
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockImplementation(
      async (id) => ({ id, photos: [], comments: [] }) as unknown as api.GalleryDetail
    )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <Editor />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByText('Open requests (2)'))
  expect(screen.getByRole('status')).toHaveTextContent('Loading the gallery…')
  expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No comments.')).toBeInTheDocument()
  expect(fetch.mock.calls.map(([id]) => id)).toEqual(['first', 'second', 'first'])
})

const review = (number: number, patch: Partial<api.ClientReview> = {}): api.ClientReview => ({
  gallery: 'studio',
  number,
  visitor: 1,
  stars: 1,
  chosen: false,
  open: 0,
  done: 0,
  open_marked: 0,
  done_marked: 0,
  version: 1,
  current_version: 2,
  ...patch,
})
const marked = { open: 1, open_marked: 1 }
const feedbackOf = (asset_id: string, reviews: api.ClientReview[]): api.GalleryPhotoFeedback => ({
  asset_id,
  reviews,
  chosen: reviews.some((r) => r.chosen),
  galleries: reviews.some((r) => r.open + r.done) ? ['studio'] : [],
  open_comments: reviews.reduce((n, r) => n + r.open, 0),
})

it('compares the saved rating with a single visit and a single marked request on six photos', () => {
  const files = [1, 2, 3, 4, 5, 6].map((n): Photo => ({
    ...photo,
    id: String(n),
    rating: n === 5 ? 0 : 5,
  }))
  const data = [
    feedbackOf('1', [review(1, marked), review(1, { visitor: 2, stars: 5 })]),
    feedbackOf('2', [review(2), review(2, { visitor: 2, stars: 4, ...marked })]),
    feedbackOf('3', [review(3, { open: 1 })]),
    feedbackOf('4', [review(4, { open: 1, done: 1, done_marked: 1 })]),
    feedbackOf('5', [review(5, marked)]),
    feedbackOf('6', [review(6, { chosen: true, stars: 0, ...marked })]),
  ]
  const tiles = withFeedback(files, data)
  const find = (filter: api.ClientFilter) =>
    filterByClient(tiles, files, data, filter).map((p) => p.id)
  expect(find({ stars: 0 })).toEqual(['1', '2', '3', '4', '5'])
  expect(find({ stars: 1 })).toEqual(['1', '2', '3', '4', '5'])
  const disagreement = { stars: 1, mine: 5 }
  expect(shownStars(files[4], { '5': { rating: 5, pick: false } })).toBe(5)
  expect(find(disagreement)).toEqual(['1', '2', '3', '4'])
  const accepted = files.map((item): Photo => (item.id === '5' ? { ...item, rating: 5 } : item))
  expect(filterByClient(withFeedback(accepted, data), accepted, data, disagreement)).toHaveLength(5)
  expect(find({ ...disagreement, comment: 'any' })).toEqual(['1', '3', '4'])
  expect(find({ ...disagreement, marked: true })).toEqual(['1', '4'])
  expect(find({ ...disagreement, marked: true, comment: 'open' })).toEqual(['1'])
  expect(find({ ...disagreement, marked: true, comment: 'done' })).toEqual(['4'])
  expect(find({ chosen: true })).toEqual(['6'])
  expect(find({ gallery: 'studio', visitor: 2, marked: true })).toEqual(['2'])
  expect(find({ mine: 5 })).toEqual(['1', '2', '3', '4', '6'])
  expect(filterByClient(files, files, undefined, { mine: 5 })).toHaveLength(5)
  expect(filterByClient(tiles, files, data, disagreement)[0].feedback?.matches).toEqual([
    review(1, marked),
  ])
})

it('keeps the matched JPEG as the edit target and never combines reviews across copies or galleries', () => {
  const raw: Photo = { ...photo, id: 'raw', type: 'RAW', pairedAssetId: 'jpeg', rating: 5 }
  const jpeg: Photo = { ...photo, id: 'jpeg', type: 'JPEG', pairedAssetId: 'raw', rating: 4 }
  const data = [
    feedbackOf('raw', [review(1)]),
    feedbackOf('jpeg', [review(2, { stars: 0, ...marked }), review(2, { gallery: 'other' })]),
  ]
  const tiles = withFeedback([{ ...raw, isStacked: true }], data)
  const find = (filter: api.ClientFilter) => filterByClient(tiles, [raw, jpeg], data, filter)
  expect(find({ stars: 1, marked: true })).toEqual([])
  expect(find({ mine: 5, marked: true })).toEqual([])
  expect(find({ mine: 4, marked: true })).toMatchObject([
    { id: 'jpeg', displayType: 'JPEG', isStacked: true },
  ])
  expect(find({ stars: 1 })).toHaveLength(1)
})

it.each([true, false])(
  'shows the matching rating, even on a photo without comments, compact: %s',
  async (compact) => {
    const reviews = [review(1), review(1, { visitor: 2, stars: 5 })]
    const data = [feedbackOf('a', reviews)]
    const [tile] = filterByClient(withFeedback([photo], data), [photo], data, { stars: 1 })
    vi.mocked(api.fetchGallery).mockResolvedValueOnce({
      id: 'studio',
      title: 'Studio',
      published: true,
      visitors: [
        { id: 1, name: 'Lea' },
        { id: 2, name: 'Lea' },
      ],
      photos: [{ number: 1, asset_id: 'a', version: 2, reviews }],
      comments: [],
    } as unknown as api.GalleryDetail)
    function RatingEditor() {
      return useClientRequests(tile, null, 1.5)?.panel
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GridView compact={compact} items={[tile]} size={120} onOpen={vi.fn()} />
        <RatingEditor />
      </QueryClientProvider>
    )
    expect(
      screen.getByRole('button', { name: /a.jpg, Client rating of 1 star/ })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Client feedback' }))
    expect(await screen.findByText('Lea (1)')).toBeInTheDocument()
    expect(screen.getByText('1 star')).toBeInTheDocument()
    expect(screen.getByText('Photo version 1 · now 2')).toBeInTheDocument()
    expect(screen.queryByText('5 stars')).toBeNull()
    fireEvent.click(screen.getByText('Show all feedback'))
    expect(screen.getByText('Lea (2)')).toBeInTheDocument()
    expect(screen.getByText('5 stars')).toBeInTheDocument()
  }
)

it('starts with the matching mark on the earlier link and keeps a reply when showing all comments', async () => {
  const reviews = [
    review(1, { visitor: -1, ...marked }),
    review(1, { visitor: 2, stars: 5, ...marked }),
  ]
  const data = [feedbackOf('a', reviews)]
  const filter = { stars: 1, comment: 'open', marked: true } as const
  const [tile] = filterByClient(withFeedback([photo], data), [photo], data, filter)
  expect(tile.feedback?.matchingOpen).toBe(1)
  const comment = {
    number: 1,
    name: 'Lea',
    by_owner: false,
    done: false,
    frame: { turn: 0 },
    created_at: '2026-12-24T11:00:00Z',
    shape: { kind: 'point', points: [[0.25, 0.5]] },
  }
  vi.mocked(api.fetchGallery).mockResolvedValueOnce({
    id: 'studio',
    title: 'Studio',
    published: true,
    visitors: [
      { id: -1, name: 'Lea', earlier: true },
      { id: 2, name: 'Lea' },
    ],
    photos: [{ number: 1, asset_id: 'a', version: 2, reviews }],
    comments: [
      { ...comment, id: 2, visitor_id: 2, text: 'Second request' },
      { ...comment, id: -1, visitor_id: -1, earlier: true, text: 'First request' },
    ],
  } as unknown as api.GalleryDetail)
  function Discussion() {
    const requests = useClientRequests(tile, null, 1.5, undefined, filter, true)!
    return (
      <>
        {requests.panel}
        {requests.overlay?.(600, 400)}
      </>
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Discussion />
    </QueryClientProvider>
  )
  expect(await screen.findByText('First request')).toBeVisible()
  expect(screen.queryByText('Second request')).toBeNull()
  expect(screen.getAllByLabelText(/^Marked place/)).toHaveLength(1)
  expect(screen.getAllByText('Lea, with the old link')).toHaveLength(2)
  expect(
    screen.getByText('Everyone with the current gallery link can read your reply.')
  ).toBeVisible()
  const draft = screen.getByRole('textbox')
  fireEvent.change(draft, { target: { value: 'Please review the new photo' } })
  fireEvent.click(screen.getByText('Show all feedback'))
  expect(screen.getByText('Second request')).toBeVisible()
  expect(screen.getAllByLabelText(/^Marked place/)).toHaveLength(2)
  expect(draft).toHaveValue('Please review the new photo')
})
