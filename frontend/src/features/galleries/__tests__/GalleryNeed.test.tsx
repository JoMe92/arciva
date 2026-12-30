import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../../shared/api/galleryHost'
import { GalleryNeed } from '../GalleryNeed'

vi.mock('../../../shared/api/galleryHost', async (original) => ({
  ...(await original<object>()),
  fetchGalleryNeed: vi.fn(),
  fetchGallerySpace: vi.fn(),
}))

const GB = 1000 ** 3
const space = (free: number | null, day: number | null = 2 * GB) =>
  vi.mocked(api.fetchGallerySpace).mockResolvedValue({
    total_bytes: free === null ? null : 10 * GB,
    free_bytes: free,
    day_bytes: day,
    sent_bytes: 0,
  })
const need = (stored: number, download = stored) =>
  vi.mocked(api.fetchGalleryNeed).mockResolvedValue({
    stored_bytes: stored,
    download_bytes: download,
  })
const show = (downloads = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GalleryNeed photoIds={['a', 'b']} fullSize downloads={downloads} />
    </QueryClientProvider>
  )

beforeEach(() => vi.clearAllMocks())

it('says what is needed and free', async () => {
  need(0.1 * GB)
  space(GB)
  show()
  expect(await screen.findByText(/which has 954 MB left/)).toHaveTextContent('about 95.4 MB')
  expect(api.fetchGalleryNeed).toHaveBeenCalledWith({ photo_ids: ['a', 'b'], full_size: true })
  expect(screen.queryByText(/probably do not fit|downloads pause/)).not.toBeInTheDocument()
})

it('warns when the photos do not fit', async () => {
  need(5 * GB)
  space(GB)
  show(false)
  expect(await screen.findByText(/These photos probably do not fit/)).toBeInTheDocument()
  expect(screen.queryByText(/downloads pause/)).not.toBeInTheDocument()
})

it('warns when few downloads reach the limit of a day', async () => {
  need(1.1 * GB, GB)
  space(5 * GB)
  show()
  expect(await screen.findByText(/After 2 complete downloads/)).toHaveTextContent('limit is 2 GB')
})

it('only says the need when the gallery host does not know more', async () => {
  need(5 * GB)
  space(null, null)
  show()
  expect(await screen.findByText(/^Needs about 4.66 GB on the gallery host\.$/)).toBeInTheDocument()
})

it('does not present a screen-size estimate as the cost of full-size downloads', async () => {
  const client = new QueryClient()
  const view = (fullSize: boolean) => (
    <QueryClientProvider client={client}>
      <GalleryNeed photoIds={['a']} fullSize={fullSize} downloads />
    </QueryClientProvider>
  )
  space(GB)
  need(0.1 * GB)
  const { rerender } = render(view(false))
  await screen.findByText(/about 95.4 MB/)
  let finish!: (value: { stored_bytes: number; download_bytes: number }) => void
  vi.mocked(api.fetchGalleryNeed).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
  rerender(view(true))
  expect(screen.queryByText(/about 95.4 MB/)).toBeNull()
  expect(screen.getByRole('status')).toBeInTheDocument()
  finish({ stored_bytes: 2 * GB, download_bytes: GB })
  expect(await screen.findByText(/probably do not fit/)).toBeVisible()
})
