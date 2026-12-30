import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import * as api from '../../../shared/api/galleries'
import { activeFilters } from '../activeFilters'
import { withFeedback, matchesClient } from '../clientFeedback'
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
  expect([a, b, pair].filter((p) => matchesClient(p, 'open'))).toEqual([a, pair])
  expect([a, b, pair].filter((p) => matchesClient(p, 'chosen'))).toEqual([b, pair])
  expect(matchesClient(b, 'comments')).toBe(true)
  expect(pair.feedback?.galleries).toEqual(['first', 'second'])
  expect(pair.picked).toBe(photo.picked)
  const change = vi.fn()
  const filters = activeFilters({
    finder: { search: '' },
    clients: { filter: 'open', change },
    filterColor: 'Any',
    showJPEG: true,
    showRAW: true,
    showVideos: true,
    showExports: true,
    hideRejected: true,
  } as unknown as WorkspaceFilterControls)
  expect(filters.map((f) => f.label)).toEqual(['Open requests'])
  filters[0].onRemove()
  expect(change).toHaveBeenCalledWith(null)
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
