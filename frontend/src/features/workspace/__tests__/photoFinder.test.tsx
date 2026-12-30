import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import PhotoFinderFields from '../components/PhotoFinderFields'
import SortSelect, { SortProblem } from '../components/SortSelect'
import { indexPhotos } from '../projectIndex'
import { usePhotoFinder } from '../photoFinder'
import type { Photo } from '../types'
import { fetchImageHubFacets, fetchImageHubMatches } from '../../../shared/api/hub'

vi.mock('../../../shared/api/hub', () => ({
  fetchImageHubFacets: vi.fn(),
  fetchImageHubMatches: vi.fn(),
}))

const photo = (status: string) => ({ id: status, status }) as Photo
const PHOTOS = [photo('READY'), photo('PROCESSING')]

function Finder({ photos = PHOTOS }: { photos?: Photo[] }) {
  const finder = usePhotoFinder('p1', indexPhotos(photos).readyCount)
  return (
    <>
      <PhotoFinderFields finder={finder} />
      <SortSelect finder={finder} />
      <SortProblem finder={finder} />
      <output>{finder.matches ? [...finder.matches].join() : 'all'}</output>
      <button onClick={finder.reset}>Reset</button>
      <button onClick={() => finder.rejectOrder('newest')}>Reject order</button>
    </>
  )
}
const renderFinder = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })
  const tree = (photos?: Photo[]) => (
    <QueryClientProvider client={client}>
      <Finder photos={photos} />
    </QueryClientProvider>
  )
  const view = render(tree())
  return { ...view, show: (photos: Photo[]) => view.rerender(tree(photos)) }
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  vi.mocked(fetchImageHubFacets).mockResolvedValue({
    cameras: [{ name: 'Canon', asset_count: 2 }],
    lenses: [],
    things: [],
  })
  vi.mocked(fetchImageHubMatches).mockResolvedValue(['a', 'b'])
})

it('asks the server for matching photos', async () => {
  renderFinder()
  expect(screen.getByText('all')).toBeInTheDocument()
  fireEvent.change(await screen.findByLabelText('Camera'), { target: { value: 'Canon' } })
  expect(await screen.findByText('a,b')).toBeInTheDocument()
  expect(screen.queryByLabelText('Lens')).toBeNull()

  fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: ' may 2024 ' } })
  await waitFor(() =>
    expect(fetchImageHubMatches).toHaveBeenLastCalledWith('p1', {
      search: 'may 2024',
      cameras: ['Canon'],
    })
  )
  fireEvent.click(screen.getByText('Reset'))
  await waitFor(() => expect(screen.getByText('all')).toBeInTheDocument())
})

it('says so if the search fails', async () => {
  vi.mocked(fetchImageHubMatches).mockRejectedValue(new Error('offline'))
  renderFinder()
  fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: 'x' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('not applied')
  expect(screen.getByText('all')).toBeInTheDocument()
})

it('remembers the order', () => {
  const { unmount } = renderFinder()
  expect(screen.getByLabelText('Sort')).toHaveValue('newest')
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'name' } })
  unmount()
  renderFinder()
  expect(screen.getByLabelText('Sort')).toHaveValue('name')
})

it('goes back to the shown order if the chosen one is not available', () => {
  renderFinder()
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'name' } })
  fireEvent.click(screen.getByText('Reject order'))
  expect(screen.getByLabelText('Sort')).toHaveValue('newest')
  expect(screen.getByRole('alert')).toHaveTextContent('could not be changed')
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'oldest' } })
  expect(screen.queryByRole('alert')).toBeNull()
})

it('searches again when a photo is processed', async () => {
  const { show } = renderFinder()
  fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: 'x' } })
  expect(await screen.findByText('a,b')).toBeInTheDocument()
  vi.mocked(fetchImageHubMatches).mockResolvedValue(['a', 'b', 'c'])
  show([photo('READY'), photo('READY')])
  expect(await screen.findByText('a,b,c')).toBeInTheDocument()
})

it('keeps the results if asking again fails', async () => {
  const { show } = renderFinder()
  fireEvent.change(screen.getByLabelText('Search photos'), { target: { value: 'x' } })
  expect(await screen.findByText('a,b')).toBeInTheDocument()
  vi.mocked(fetchImageHubMatches).mockClear().mockRejectedValue(new Error('offline'))
  window.dispatchEvent(new Event('visibilitychange'))
  await waitFor(() => expect(fetchImageHubMatches).toHaveBeenCalledTimes(2))
  show(PHOTOS)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('a,b')).toBeInTheDocument()
})

it.each([
  ['newest', 'Newest'],
  ['added', 'Added'],
] as const)('says the order %s in one word on a phone (BTN-8, D209)', (order, word) => {
  const { container } = render(<SortSelect finder={{ order, setOrder: vi.fn() }} compact />)
  expect(container.querySelector('label > span')).toHaveTextContent(new RegExp(`^${word}$`))
})
