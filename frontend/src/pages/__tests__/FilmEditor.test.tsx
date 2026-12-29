import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import NewCreationDialog from '../../features/creations/NewCreationDialog'
import * as api from '../../shared/api/creations'
import * as soundsApi from '../../shared/api/sounds'
import { triggerBrowserDownload } from '../../shared/downloads'
import { answerQuestion, noteMobileData, resetMobileData } from '../../shared/mobileData'
import CreationEditor from '../CreationEditor'

vi.mock('../../shared/api/creations', async (original) => ({
  ...(await original<typeof api>()),
  fetchCreation: vi.fn(),
  saveCreation: vi.fn(),
  createCreation: vi.fn(),
  exportCreation: vi.fn(),
}))
vi.mock('../../shared/api/sounds', async (original) => ({
  ...(await original<typeof soundsApi>()),
  fetchSounds: vi.fn(),
  sendSound: vi.fn(),
  deleteSound: vi.fn(),
}))
vi.mock('../../features/creations/videoLength', () => ({
  pageSeconds: vi.fn(async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 7.5]))),
  videoUrl: (id: string) => `/video/${id}`,
}))
vi.mock('../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))
vi.mock('../../features/agent/Agent', () => ({ AgentButton: () => null }))
vi.mock('../../features/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../../features/creations/usePictures', () => ({ usePictures: () => ({}) }))

const scene = (asset_id: string): api.CreationPage => ({
  background: '#000000',
  items: [
    {
      type: 'photo',
      asset_id,
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
      fill: false,
      focus_x: 0.5,
      focus_y: 0.5,
      zoom: 1,
    },
  ],
})
const FILM: api.Creation = {
  id: 'one',
  kind: 'film',
  title: 'Summer',
  project_id: null,
  project_title: null,
  revision: 1,
  created_at: '2026-12-24T12:00:00Z',
  updated_at: '2026-12-24T12:00:00Z',
  document: {
    version: 1,
    size: { width: 1920, height: 1080, unit: 'px' },
    pages: [scene('a'), { ...scene('b'), seconds: 2 }, scene('c')],
    film: { seconds: 4, transition: 'fade', motion: true },
  },
  photos: [],
  missing: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchCreation).mockResolvedValue(FILM)
  vi.mocked(soundsApi.fetchSounds).mockResolvedValue([])
  // Not part of the test environment.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.mocked(api.saveCreation).mockImplementation(async (_, change) => ({ ...FILM, ...change }))
})
afterEach(() => vi.useRealTimers())

const show = (element: React.ReactNode, path = '/creations/one') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: '/creations/:id', element: <CreationEditor /> },
            { path: '/new', element },
          ],
          { initialEntries: [path] }
        )}
      />
    </QueryClientProvider>
  )

it('starts a film with a scene for each photo', async () => {
  vi.mocked(api.createCreation).mockResolvedValue(FILM)
  const photos = [
    { id: 'a', ratio: 1.5 },
    { id: 'b', ratio: 0.7 },
  ]
  show(<NewCreationDialog photos={photos} projectId="p" title="Summer" onClose={vi.fn()} />, '/new')
  fireEvent.click(screen.getByRole('radio', { name: 'Film' }))
  fireEvent.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(api.createCreation).toHaveBeenCalled())
  const made = vi.mocked(api.createCreation).mock.calls[0][0]
  expect(made).toMatchObject({ kind: 'film', project_id: 'p' })
  expect(made.document).toMatchObject({
    size: { width: 3840, height: 2160 },
    film: { seconds: 4, transition: 'fade', motion: true },
  })
  // Nothing of a photo is cut off, and nothing is around it but black.
  expect(made.document.pages).toHaveLength(2)
  expect(made.document.pages[1]).toMatchObject({
    background: '#000000',
    items: [{ asset_id: 'b', fill: false, y: 0, height: 2160 }],
  })
})

it('changes how long the pages are shown', async () => {
  show(null)
  expect(await screen.findByText('0:10')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Seconds for each page'), { target: { value: '5' } })
  expect(screen.getByText('0:12')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('switch', { name: 'Another time for this page' }))
  fireEvent.change(screen.getByLabelText('Seconds for this page'), { target: { value: '8' } })
  expect(screen.getByText('0:15')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('switch', { name: 'Slow movement' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add text' }))
  await waitFor(() => expect(api.saveCreation).toHaveBeenCalled(), { timeout: 5000 })
  const { document } = vi.mocked(api.saveCreation).mock.calls.at(-1)![1]
  expect(document.film).toEqual({ seconds: 5, transition: 'fade', motion: false })
  // Dark letters could not be read on the black page.
  expect(document.pages[0].items[1]).toMatchObject({ type: 'text', color: '#ffffff' })
  expect(document.pages.map(({ seconds }) => seconds)).toEqual([8, 2, undefined])
})

it('plays the film', async () => {
  show(null)
  const play = await screen.findByRole('button', { name: 'Play' })
  vi.useFakeTimers()
  fireEvent.click(play)
  expect(screen.getByText('1 of 3 · 0:10')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(4000))
  expect(screen.getByText('2 of 3 · 0:10')).toBeInTheDocument()
  // This one is shorter.
  act(() => vi.advanceTimersByTime(2000))
  expect(screen.getByText('3 of 3 · 0:10')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(4000))
  const dialog = within(screen.getByRole('dialog', { name: 'Preview of the film' }))
  expect(dialog.getByRole('button', { name: 'Play' })).toBeInTheDocument()
})

it('goes on after a break with what is left of the page', async () => {
  show(null)
  const play = await screen.findByRole('button', { name: 'Play' })
  vi.useFakeTimers()
  fireEvent.click(play)
  const dialog = within(screen.getByRole('dialog', { name: 'Preview of the film' }))
  act(() => vi.advanceTimersByTime(3000))
  fireEvent.click(dialog.getByRole('button', { name: 'Pause' }))
  act(() => vi.advanceTimersByTime(10_000))
  fireEvent.click(dialog.getByRole('button', { name: 'Play' }))
  act(() => vi.advanceTimersByTime(900))
  expect(dialog.getByText(/^1 of 3/)).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(100))
  expect(dialog.getByText(/^2 of 3/)).toBeInTheDocument()
  // Also on the last page, which is not the end yet.
  act(() => vi.advanceTimersByTime(2000))
  act(() => vi.advanceTimersByTime(1000))
  fireEvent.click(dialog.getByRole('button', { name: 'Pause' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Play' }))
  expect(dialog.getByText(/^3 of 3/)).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(3000))
  fireEvent.click(dialog.getByRole('button', { name: 'Play' }))
  expect(dialog.getByText(/^1 of 3/)).toBeInTheDocument()
})

it('exports one file and tells how far it is', async () => {
  let finish = () => {}
  vi.mocked(api.exportCreation).mockImplementation(async (_id, _body, options) => {
    options?.onProgress?.({ completed: 3, total: 3, percent: 62 })
    await new Promise<void>((resolve) => (finish = resolve))
    return { url: '/film', filename: 'Summer.mp4' }
  })
  show(null)
  fireEvent.click(await screen.findByRole('button', { name: 'Export' }))
  expect(screen.getByRole('radio', { name: 'Film (MP4)' })).toBeChecked()
  fireEvent.click(screen.getAllByRole('button', { name: 'Export' }).at(-1)!)
  expect(await screen.findByRole('button', { name: 'Making the film, 62%' })).toBeDisabled()
  finish()
  await waitFor(() => expect(triggerBrowserDownload).toHaveBeenCalledWith('/film', 'Summer.mp4'))
  expect(vi.mocked(api.exportCreation).mock.calls[0][1]).toEqual({ format: 'MP4' })
})

const lastDocument = () => vi.mocked(api.saveCreation).mock.calls.at(-1)![1].document
const asset = (id: string, video = false): api.CreationAsset => ({
  id,
  name: `${id}.mp4`,
  raw: false,
  video,
  width: 1920,
  height: 1080,
  thumb_url: null,
  medium_url: null,
  grid_url: null,
  preview_url: null,
  edits: null,
})

it('gives each video a page as long as the video', async () => {
  vi.mocked(api.createCreation).mockResolvedValue(FILM)
  const photos = [{ id: 'a' }, { id: 'v', video: true }, { id: 'b' }, { id: 'c' }]
  show(<NewCreationDialog photos={photos} projectId={null} title="" onClose={vi.fn()} />, '/new')
  expect(screen.getByText(/Only a film can show videos/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'Film' }))
  fireEvent.change(screen.getByLabelText(/Photos on a page/), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(api.createCreation).toHaveBeenCalled())
  const { pages } = vi.mocked(api.createCreation).mock.calls[0][0].document
  const ids = pages.map(({ items }) => items.map((item) => 'asset_id' in item && item.asset_id))
  expect(ids).toEqual([['a'], ['v'], ['b', 'c']])
  expect(pages.map(({ seconds }) => seconds)).toEqual([undefined, 7.5, undefined])
})

it('starts with a film if only videos were chosen', () => {
  const photos = [{ id: 'v', video: true }]
  show(<NewCreationDialog photos={photos} projectId={null} title="" onClose={vi.fn()} />, '/new')
  expect(screen.getByRole('radio', { name: 'Film' })).toBeChecked()
})

it('plays videos from the chosen moment, and only while their page is shown', async () => {
  const pages = [structuredClone(FILM.document.pages[0]), scene('b')]
  Object.assign(pages[0].items[0], { start: 3, volume: 0.5 })
  vi.mocked(api.fetchCreation).mockResolvedValue({
    ...FILM,
    document: { ...FILM.document, pages },
    photos: [asset('a', true), asset('b')],
  })
  show(null)
  fireEvent.click(await screen.findByRole('button', { name: 'Play' }))
  const video = document.querySelector('video')!
  expect(video).toHaveAttribute('src', '/video/a')
  fireEvent.loadedMetadata(video)
  expect([video.currentTime, video.volume]).toEqual([3, 0.5])
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
  // It has a movement of its own.
  expect(document.querySelectorAll('.film-motion')).toHaveLength(0)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' })
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled()
  expect(document.querySelectorAll('.film-motion')).toHaveLength(1)
})

it('loads no video and no music with mobile data before the user wants it', async () => {
  const app = window as Window & { Capacitor?: unknown }
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_: string, method: string) =>
      method === 'may' ? { allowed: false, reason: 'metered' } : { id: '1' },
  }
  noteMobileData({
    network: 'metered',
    saver: false,
    choice: 'lists',
    limitBytes: 0,
    state: 'saving',
    reason: 'metered',
    used: { total: 0, pictures: 0, uploads: 0 },
    allowed: null,
  })
  const film = { ...FILM.document.film!, music: { sound_id: 'song', start: 5, volume: 1 } }
  vi.mocked(api.fetchCreation).mockResolvedValue({
    ...FILM,
    document: { ...FILM.document, film },
    photos: [asset('a', true)],
  })
  vi.mocked(soundsApi.fetchSounds).mockResolvedValue([SONG])
  show(null)
  await screen.findByText('Summer rain')
  fireEvent.click(screen.getByRole('button', { name: 'Play' }))
  expect(document.querySelector('video, audio')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Load videos and music' }))
  await waitFor(() => {
    act(() => answerQuestion(true))
    expect(document.querySelectorAll('video, audio')).toHaveLength(2)
  })
  resetMobileData()
  delete app.Capacitor
})

it('begins again with the video and the music', async () => {
  const pages = [structuredClone(FILM.document.pages[0])]
  Object.assign(pages[0].items[0], { start: 3 })
  const film = { ...FILM.document.film!, music: { sound_id: 'song', start: 5, volume: 0 } }
  vi.mocked(api.fetchCreation).mockResolvedValue({
    ...FILM,
    document: { ...FILM.document, pages, film },
    photos: [asset('a', true)],
  })
  vi.mocked(soundsApi.fetchSounds).mockResolvedValue([SONG])
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(95)
  show(null)
  await screen.findByText('Summer rain')
  const play = screen.getByRole('button', { name: 'Play' })
  vi.useFakeTimers()
  fireEvent.click(play)
  const [video, audio] = [document.querySelector('video')!, document.querySelector('audio')!]
  expect(audio.muted).toBe(true)
  act(() => vi.advanceTimersByTime(4000))
  video.currentTime = 7
  audio.currentTime = 9
  const dialog = within(screen.getByRole('dialog', { name: 'Preview of the film' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Play' }))
  expect([video.currentTime, audio.currentTime]).toEqual([3, 5])
})

const SONG: soundsApi.Sound = {
  id: 'song',
  title: 'Summer rain',
  artist: 'Somebody',
  seconds: 95,
  size_bytes: 5,
  created_at: '2026-12-24T12:00:00Z',
}

it('adds music from a file and changes it', async () => {
  vi.mocked(soundsApi.sendSound).mockImplementation(async () => {
    vi.mocked(soundsApi.fetchSounds).mockResolvedValue([SONG])
    return SONG
  })
  show(null)
  fireEvent.click(await screen.findByRole('button', { name: 'Add music' }))
  const file = new File(['x'], 'rain.mp3')
  fireEvent.change(screen.getByLabelText('Music file'), { target: { files: [file] } })
  expect(await screen.findByRole('radio', { name: /Summer rain/ })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Use' }))
  expect(await screen.findByText('Summer rain')).toBeInTheDocument()
  fireEvent.change(await screen.findByLabelText('The music begins at (seconds)'), {
    target: { value: '12.5' },
  })
  fireEvent.change(screen.getByRole('slider', { name: /Volume of the music/ }), {
    target: { value: '40' },
  })
  await waitFor(() => expect(api.saveCreation).toHaveBeenCalled(), { timeout: 5000 })
  expect(lastDocument().film?.music).toEqual({ sound_id: 'song', start: 12.5, volume: 0.4 })
  fireEvent.click(screen.getByRole('button', { name: 'Remove the music' }))
  expect(screen.getByRole('button', { name: 'Add music' })).toBeInTheDocument()
})

it('says that the music was deleted', async () => {
  const film = { ...FILM.document.film!, music: { sound_id: 'song', start: 0, volume: 1 } }
  vi.mocked(api.fetchCreation).mockResolvedValue({
    ...FILM,
    document: { ...FILM.document, film },
  })
  vi.mocked(soundsApi.fetchSounds).mockResolvedValue([SONG])
  vi.mocked(soundsApi.deleteSound).mockImplementation(async () => {
    vi.mocked(soundsApi.fetchSounds).mockResolvedValue([])
  })
  show(null)
  expect(await screen.findByText('Summer rain')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Change' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Music' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Delete Summer rain' }))
  expect(soundsApi.deleteSound).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByRole('button', { name: 'Delete the music' }))
  expect(await screen.findByText('This music was deleted.')).toBeInTheDocument()
})
