import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../shared/api/galleries'
import { ThemeProvider } from '../../shared/theme'
import GalleryPage from '../GalleryPage'

vi.mock('../../shared/api/assets', async (original) => ({
  ...(await original<object>()),
  listAssetProjects: vi.fn(async () => [{ project_id: 'project', name: 'Portraits' }]),
}))
vi.mock('../../shared/api/galleries', async (original) => ({
  ...(await original<typeof api>()),
  fetchGallery: vi.fn(),
  changeGallery: vi.fn(),
  createGallery: vi.fn(),
  fetchGalleries: vi.fn(async () => []),
  markGallerySeen: vi.fn(async () => undefined),
  syncGalleryFeedback: vi.fn(async () => undefined),
  removeFromGallery: vi.fn(async () => undefined),
  refreshGallery: vi.fn(async () => undefined),
  answerInGallery: vi.fn(async () => undefined),
  finishComment: vi.fn(async () => undefined),
  deleteGalleryComment: vi.fn(async () => undefined),
  reopenForVisitor: vi.fn(async () => undefined),
}))
vi.mock('../../shared/api/galleryHost', async (original) => ({
  ...(await original<object>()),
  fetchGalleryHost: vi.fn(async () => ({ connected: true, address: 'https://my.fly.dev' })),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const photo = (number: number, patch: Partial<api.GalleryPhoto> = {}): api.GalleryPhoto => ({
  number,
  asset_id: `asset-${number}`,
  version: 1,
  width: 600,
  height: 400,
  chosen_by: [],
  note: '',
  stars: [],
  ...patch,
})
const comment = (id: number, number: number | null, text: string): api.GalleryComment => ({
  id,
  number,
  text,
  shape: null,
  created_at: '2026-12-24T12:00:00Z',
  done: false,
  by_owner: false,
  name: 'Anna',
})
const gallery = (patch: Partial<api.GalleryDetail> = {}): api.GalleryDetail => ({
  id: 'one',
  title: 'Norway',
  downloads: false,
  expires_at: null,
  created_at: '2026-12-24T12:00:00Z',
  token: 'secret',
  total: 3,
  finished: 3,
  status: 'ready',
  error_message: null,
  has_password: false,
  views: 2,
  last_viewed_at: null,
  selection: true,
  selection_limit: null,
  selection_sent_at: '2026-12-24T12:00:00Z',
  selection_new: true,
  chosen: 1,
  on_host: true,
  link: 'https://my.fly.dev/g/secret',
  published: true,
  comments_allowed: true,
  project_id: 'project',
  photos: [photo(1, { chosen_by: ['Anna'], stars: [['Anna', 5]] }), photo(2), photo(4)],
  visitors: [
    { id: 7, name: 'Anna', sent_at: '2026-12-24T12:00:00Z', message: 'Thanks', chosen: 1 },
  ],
  comments: [comment(1, 2, 'Brighter, please'), comment(2, null, 'Very nice')],
  ...patch,
})

function show(patch: Partial<api.GalleryDetail> = {}, state?: unknown) {
  vi.mocked(api.fetchGallery).mockResolvedValue(gallery(patch))
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[{ pathname: '/galleries/one', state }]}>
          <Routes>
            <Route path="/galleries/:id" element={<GalleryPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
const section = (name: string) => within(screen.getByRole('region', { name }))
beforeEach(() => vi.clearAllMocks())

it('shows which photos are shared, and what visitors said', async () => {
  show()
  expect(
    await screen.findByRole('button', { name: 'Photo 1, selected by 1, 5 stars' })
  ).toBeInTheDocument()
  expect(screen.getByLabelText('Link')).toHaveValue('https://my.fly.dev/g/secret')
  const photos = section('Shared photos')
  expect(photos.getAllByRole('button', { name: /^Photo/ })).toHaveLength(3)
  fireEvent.click(photos.getByRole('button', { name: 'With comments 1' }))
  expect(photos.getAllByRole('button', { name: /^Photo/ })).toHaveLength(1)
  expect(section('About the whole gallery').getByText('Very nice')).toBeInTheDocument()
  // The same menu as in the list.
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Norway' }))
  expect(screen.getByRole('menuitem', { name: 'Change gallery…' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Delete gallery…' })).toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  await waitFor(() => expect(api.markGallerySeen).toHaveBeenCalledWith('one'))
  fireEvent.click(section('Visitors').getByRole('button', { name: 'Let them change it again' }))
  await waitFor(() => expect(api.reopenForVisitor).toHaveBeenCalledWith('one', 7))
})

const steps = () =>
  within(screen.getByRole('region', { name: 'Progress of the gallery' }))
    .getAllByRole('listitem')
    .map((step) => step.textContent)

it('fits photos and feedback to the space left beside the chat (LAY-1, LAY-13)', async () => {
  show()
  const photos = await screen.findByRole('region', { name: 'Shared photos' })
  expect(photos.closest('main')).toHaveClass('@container')
  expect(photos).toHaveClass('@5xl:col-start-1')
  expect(within(photos).getByRole('list')).toHaveClass('@5xl:grid-cols-6')
  for (const name of ['Visitors', 'About the whole gallery']) {
    expect(screen.getByRole('region', { name })).toHaveClass('@5xl:col-start-2')
  }
})

it('shows how far the gallery is, and leads on with the selection', async () => {
  show()
  await screen.findByRole('region', { name: 'Progress of the gallery' })
  expect(steps()).toEqual([
    expect.stringMatching(/Shared, done/),
    expect.stringMatching(/Opened, done/),
    expect.stringMatching(/Selection received, done/),
    expect.stringMatching(/Finished photos delivered, open/),
  ])
  // One filled button in the view.
  expect(document.querySelectorAll('.btn--primary')).toHaveLength(1)
  const take = screen.getByRole('button', { name: 'Take the selection into the project…' })
  expect(take).toHaveClass('btn--primary')
  fireEvent.click(screen.getByRole('button', { name: 'Deliver finished photos…' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'Share 1 photo' }))
  expect(dialog.getByRole('radio', { name: /^Deliver finished photos/ })).toBeChecked()
  expect(dialog.getByLabelText('Title')).toHaveValue('Norway: finished photos')
  await waitFor(() => expect(dialog.getByRole('button', { name: 'Create link' })).toBeEnabled())
  vi.mocked(api.createGallery).mockResolvedValue({ ...gallery(), id: 'two' })
  fireEvent.click(dialog.getByRole('button', { name: 'Create link' }))
  await waitFor(() =>
    expect(api.createGallery).toHaveBeenCalledWith(
      expect.objectContaining({
        photo_ids: ['asset-1'],
        delivers_id: 'one',
        downloads: true,
        full_size: true,
        on_host: true,
      })
    )
  )
})

it('ends with the delivery, until another selection arrives', async () => {
  const delivery = { id: 'two', created_at: '2026-12-25T12:00:00Z', on_host: true, ready: true }
  show({ delivery })
  await screen.findByRole('link', { name: 'Open the finished photos' })
  expect(steps()[3]).toMatch(/Finished photos delivered, done/)
  cleanup()
  show({ delivery, selection_sent_at: '2026-12-26T12:00:00Z' })
  await screen.findByRole('button', { name: 'Take the selection into the project…' })
  expect(steps()[3]).toMatch(/Finished photos delivered, open/)
})

it('puts a gallery of this computer on the internet first', async () => {
  show({
    on_host: false,
    link: null,
    selection: false,
    selection_sent_at: null,
    selection_new: false,
    chosen: 0,
    visitors: [],
    comments: [],
    photos: [photo(1)],
  })
  await screen.findByText(/This gallery is not on the internet yet/)
  expect(steps()).toEqual([
    expect.stringMatching(/Shared, open.*only on this computer/),
    expect.stringMatching(/Opened, done/),
  ])
  expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: 'Put on the internet…' }))
  expect(await screen.findByRole('dialog', { name: 'Put on the internet' })).toBeInTheDocument()
})

it('keeps what visitors said with the old link, and says so', async () => {
  const anna = { name: 'Anna', message: '', chosen: 1 }
  show({
    selection_sent_at: null,
    views: 0,
    photos: [
      photo(1, {
        chosen_by: ['Anna', 'Anna'],
        stars: [
          ['Anna', 2],
          ['Anna', 5],
        ],
      }),
    ],
    visitors: [
      { ...anna, id: -1, sent_at: '2026-12-24T12:00:00Z', message: 'Thanks', earlier: true },
      { ...anna, id: -2, name: 'Ben', sent_at: null, earlier: true },
    ],
    comments: [{ ...comment(-1, null, 'Very nice'), earlier: true }, comment(1, 1, 'Darker')],
  })
  await screen.findByRole('region', { name: 'Progress of the gallery' })
  // Nobody has opened the new link.
  expect(steps()[1]).toMatch(/Opened, open/)
  const visitors = section('Visitors')
  expect(visitors.getByText('Thanks')).toBeInTheDocument()
  expect(visitors.getAllByText(/with the old link/)).toHaveLength(2)
  expect(visitors.getByText(/selection not sent · with the old link/)).toBeInTheDocument()
  // Nobody could send it again.
  expect(visitors.queryByRole('button', { name: 'Let them change it again' })).toBeNull()
  const talk = section('About the whole gallery')
  expect(talk.getByText('Anna, with the old link')).toBeInTheDocument()
  expect(talk.getByText(/are only here for you/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^Photo 1/ }))
  const dialog = within(screen.getByRole('dialog', { name: 'Photo 1 of 1' }))
  expect(dialog.getByText('Anna: 2 of 5 stars')).toBeInTheDocument()
  expect(dialog.getByText('Anna: 5 of 5 stars')).toBeInTheDocument()
  expect(dialog.queryByText(/are only here for you/)).toBeNull()
})

it.each([
  [false, null],
  [true, /earlier version of Arciva/],
])('asks for the password only if it has to: %s', async (password_again, hint) => {
  show({ on_host: false, link: null, has_password: true, password_again, still_choosing: 1 })
  fireEvent.click(await screen.findByRole('button', { name: 'Put on the internet…' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'Put on the internet' }))
  expect(dialog.getByText(/1 visitor is still choosing/)).toBeInTheDocument()
  if (hint) expect(dialog.getByText(hint)).toBeInTheDocument()
  else expect(dialog.queryByLabelText(/Password for visitors/)).toBeNull()
})

it.each([
  { item: { ...comment(-2, null, 'Very nice'), earlier: true }, kind: 'comment' },
  { item: { ...comment(3, 2, 'Done as requested'), by_owner: true }, kind: 'reply' },
])('asks before deleting a gallery $kind', async ({ item, kind }) => {
  show({ comments: [item] })
  await screen.findByRole('region', { name: 'Shared photos' })
  if (item.number) fireEvent.click(screen.getByRole('button', { name: /^Photo 2/ }))
  const talk = item.number ? within(screen.getByRole('dialog')) : section('About the whole gallery')
  const trigger = () => talk.getByRole('button', { name: /^Delete…?$/ })
  fireEvent.click(trigger())
  expect(talk.queryByRole('alert')).toHaveTextContent(`This ${kind} will be deleted for good.`)
  const keep = talk.getByRole('button', { name: 'Keep' })
  expect(keep).toHaveFocus()
  fireEvent.click(keep)
  expect(talk.queryByRole('alert')).toBeNull()
  expect(trigger()).toHaveFocus()
  expect(api.deleteGalleryComment).not.toHaveBeenCalled()
  fireEvent.click(trigger())
  vi.mocked(api.fetchGallery).mockResolvedValue(gallery({ comments: [] }))
  fireEvent.click(talk.getByRole('button', { name: `Delete ${kind}` }))
  await waitFor(() => expect(talk.queryByText(item.text)).toBeNull())
  expect(api.deleteGalleryComment).toHaveBeenCalledExactlyOnceWith('one', item.id)
})

it('answers, finishes comments, and removes a photo', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Photo 2, 1 comment' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Photo 2 of 3' }))
  expect(dialog.getByText('Brighter, please')).toBeInTheDocument()
  fireEvent.change(dialog.getByLabelText('Answer about this photo'), { target: { value: 'Sure' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Send comment' }))
  await waitFor(() => expect(api.answerInGallery).toHaveBeenCalledWith('one', 2, 'Sure'))
  fireEvent.click(dialog.getByRole('button', { name: 'Mark as done' }))
  await waitFor(() => expect(api.finishComment).toHaveBeenCalledWith('one', 1, true))
  await waitFor(() =>
    expect(dialog.getByRole('button', { name: 'Remove from the gallery' })).toBeEnabled()
  )
  fireEvent.click(dialog.getByRole('button', { name: 'Remove from the gallery' }))
  await waitFor(() => expect(api.removeFromGallery).toHaveBeenCalledWith('one', 2))
})

it('makes the copies again, and says when the link does not work', async () => {
  show({ expires_at: '2020-01-02T12:00:00Z', selection_new: false })
  fireEvent.click(await screen.findByRole('button', { name: 'Update photos' }))
  await waitFor(() => expect(api.refreshGallery).toHaveBeenCalledWith('one'))
  expect(screen.getByText(/The link does not work any more/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Link')).toBeNull()
  expect(api.markGallerySeen).not.toHaveBeenCalled()
})

const review = (number: number, visitor: number, stars: number, marks = 0): api.ClientReview => ({
  gallery: 'one',
  number,
  visitor,
  stars,
  version: 1,
  current_version: 2,
  chosen: false,
  open: marks,
  open_marked: marks,
  done: 0,
  done_marked: 0,
})
const responses = {
  feedback_revision: 10,
  photos: [
    photo(1, {
      version: 2,
      stars: [
        ['Anna', 5],
        ['Anna', 1],
      ],
      reviews: [review(1, 7, 5), review(1, 8, 1, 1)],
    }),
    photo(2, { version: 2, stars: [['Anna', 1]], reviews: [review(2, 7, 1), review(2, 8, 0, 1)] }),
  ],
  visitors: [7, 8].map((id) => ({ id, name: 'Anna', sent_at: null, chosen: 0, message: '' })),
  comments: [
    {
      ...comment(9, 1, 'Dust on the lens'),
      visitor_id: 8,
      version: 1,
      shape: { kind: 'point' as const, points: [[0.5, 0.5] as [number, number]] },
    },
  ],
} satisfies Partial<api.GalleryDetail>

it('keeps individual ratings and finds the marked request by the same visitor', async () => {
  show(responses)
  await screen.findByText(/Feedback version 10/)
  await waitFor(() => expect(api.markGallerySeen).toHaveBeenCalledWith('one', 10))
  expect(screen.getByRole('link', { name: 'Show in project' })).toHaveAttribute(
    'href',
    '/projects/project'
  )
  fireEvent.click(screen.getByText('Filter client feedback'))
  fireEvent.change(screen.getByLabelText('Client rating'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'With a marked place' }))
  expect(screen.queryByRole('button', { name: /^Photo 2/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Photo 1, 1 star, 1 other rating/ }))
  const dialog = within(screen.getByRole('dialog', { name: 'Photo 1 of 1' }))
  expect(dialog.getByText(/Anna \(2\): 1 of 5 stars/)).toBeInTheDocument()
  expect(dialog.getByText(/Anna \(1\): 5 of 5 stars/)).toBeInTheDocument()
  expect(dialog.getAllByText('Photo version 1 · now 2')).toHaveLength(3)
  expect(dialog.getByText('Dust on the lens')).toBeInTheDocument()
  expect(dialog.queryByLabelText('Show place 1')).toBeNull()
  fireEvent.click(dialog.getByRole('button', { name: 'Close' }))
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
  expect(screen.getByText('Filter client feedback').closest('summary')).toHaveFocus()
  expect(screen.getByRole('button', { name: /^Photo 2/ })).toBeInTheDocument()
})

it('opens the requested copy from the library without acknowledging an unseen overview', async () => {
  show(
    { ...responses, project_id: null },
    { photo: 'asset-1', feedback: { gallery: 'one', visitor: 8, stars: 1 } }
  )
  await screen.findByText('Dust on the lens')
  expect(await screen.findByRole('link', { name: 'Open in Portraits' })).toHaveAttribute(
    'href',
    '/projects/project'
  )
  expect(api.markGallerySeen).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(api.markGallerySeen).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
  await waitFor(() => expect(api.markGallerySeen).toHaveBeenCalledWith('one', 10))
})

it('keeps the previous version after an offline check and reads the new one on retry', async () => {
  vi.mocked(api.syncGalleryFeedback).mockRejectedValueOnce(new Error('Offline'))
  show(responses)
  fireEvent.click(await screen.findByRole('button', { name: 'Refresh feedback' }))
  expect(await screen.findByText(/Showing the last known state.+Offline/)).toBeInTheDocument()
  expect(screen.getByText(/Feedback version 10/)).toBeInTheDocument()
  expect(screen.queryByText('Feedback checked.')).toBeNull()
  vi.mocked(api.fetchGallery).mockResolvedValue(gallery({ ...responses, feedback_revision: 11 }))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh feedback' }))
  await screen.findByText('Feedback checked.')
  expect(await screen.findByText(/Feedback version 11/)).toBeInTheDocument()
  expect(api.syncGalleryFeedback).toHaveBeenCalledTimes(2)
  await waitFor(() => expect(api.markGallerySeen).toHaveBeenCalledWith('one', 11))
})
