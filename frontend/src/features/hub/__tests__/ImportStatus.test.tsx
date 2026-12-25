import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { completeUpload, initUpload, putUpload, receivedBytes } from '../../../shared/api/uploads'
import { getAi } from '../../../shared/api/ai'
import { fetchHomeWaiting, HOME_WAITING_KEY } from '../../../shared/api/homeStorage'
import { fetchProcessingState } from '../../../shared/api/processing'
import ImportStatus from '../components/ImportStatus'
import { forgetImport, startImport } from '../importPhotos'
import { ProgressSlot } from '../progressSlot'

vi.mock('../../../shared/api/uploads', () => ({
  initDirectUpload: vi.fn(),
  initUpload: vi.fn(),
  putUpload: vi.fn(),
  receivedBytes: vi.fn(),
  completeUpload: vi.fn(),
}))
vi.mock('../../../shared/api/processing', () => ({ fetchProcessingState: vi.fn() }))
vi.mock('../../../shared/api/homeStorage', async (original) => ({
  ...(await original<object>()),
  fetchHomeWaiting: vi.fn(),
}))
vi.mock('../../../shared/api/ai', () => ({ getAi: vi.fn() }))

const client = new QueryClient()
const file = (name: string) => new File([name], name, { type: 'image/jpeg' })
const show = () =>
  render(
    <QueryClientProvider client={client}>
      <ImportStatus />
    </QueryClientProvider>
  )
const start = (names: string[]) => act(async () => startImport(names.map(file), client, 'project'))

const AI = { enabled: false, problem: null, waiting: 0 }
const aiSays = (state: object) =>
  vi.mocked(getAi).mockResolvedValue({ ...AI, ...state } as Awaited<ReturnType<typeof getAi>>)

beforeEach(() => {
  client.clear()
  vi.mocked(getAi).mockReset()
  aiSays({})
  vi.mocked(fetchHomeWaiting).mockReset().mockResolvedValue({
    connected: false,
    there: false,
    last_seen_at: null,
    asset_ids: [],
  })
  vi.mocked(fetchProcessingState)
    .mockReset()
    .mockResolvedValue({ running: true, waiting: 0, originals: 'connected' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(initUpload)
    .mockReset()
    .mockImplementation(async (_, { filename }) => ({
      assetId: filename,
      uploadToken: 't',
      maxBytes: 1,
      known: false,
    }))
  vi.mocked(putUpload).mockReset().mockResolvedValue({ ok: true, bytes: 1 })
  vi.mocked(receivedBytes).mockReset().mockResolvedValue(0)
  vi.mocked(completeUpload).mockReset().mockResolvedValue({ status: 'QUEUED' })
})
afterEach(() => act(async () => forgetImport()))

it('imports the other photos when one fails, and goes on with it afterwards', async () => {
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Network error'))
  vi.mocked(receivedBytes).mockResolvedValue(3)
  show()
  await start(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'])

  expect(await screen.findByText('1 photo not imported')).toBeInTheDocument()
  expect(screen.getByText('1.jpg')).toBeInTheDocument()
  expect(completeUpload).toHaveBeenCalledTimes(4)

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
  expect(await screen.findByText('1 photo imported')).toBeInTheDocument()
  expect(completeUpload).toHaveBeenLastCalledWith('1.jpg', 't')
  // No second, empty photo in the project.
  expect(initUpload).toHaveBeenCalledTimes(5)
  // Only the rest is sent.
  expect(vi.mocked(putUpload).mock.lastCall?.[4]).toBe(3)
})

const WAIT = { timeout: 5_000 }

it('says when the memory card can be erased', async () => {
  const waiting = { connected: true, there: true, last_seen_at: null }
  vi.mocked(fetchHomeWaiting).mockResolvedValue({ ...waiting, asset_ids: [] })
  // What was known before the import must not count.
  client.setQueryData(HOME_WAITING_KEY, { ...waiting, asset_ids: [] })
  vi.mocked(fetchHomeWaiting).mockResolvedValueOnce({ ...waiting, asset_ids: ['1.jpg'] })
  show()
  await start(['1.jpg'])
  expect(
    await screen.findByText(/1 photo on the way home. Keep the memory card/, {}, WAIT)
  ).toBeVisible()
  expect(screen.queryByText(/erase the card/)).toBeNull()
  await act(() => client.refetchQueries({ queryKey: HOME_WAITING_KEY }))
  expect(
    await screen.findByText(/All photos are at home. You can erase the card/, {}, WAIT)
  ).toBeVisible()
})

it('begins again when the server does not know the upload any more', async () => {
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Network error'))
  vi.mocked(receivedBytes).mockRejectedValue(Object.assign(new Error('gone'), { status: 403 }))
  show()
  await start(['1.jpg'])
  await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Try again' })))
  expect(await screen.findByText('1 photo imported')).toBeInTheDocument()
  expect(initUpload).toHaveBeenCalledTimes(2)
  expect(vi.mocked(putUpload).mock.lastCall?.[4]).toBe(0)
})

it('does not send a file that the account already has', async () => {
  vi.mocked(initUpload).mockResolvedValueOnce({
    assetId: 'a',
    uploadToken: 't',
    maxBytes: 5,
    known: true,
  })
  vi.mocked(completeUpload).mockResolvedValueOnce({ status: 'DUPLICATE', assetId: 'old' })
  show()
  const photo = file('1.jpg')
  photo.arrayBuffer = async () => new TextEncoder().encode('1.jpg').buffer as ArrayBuffer
  await act(async () => startImport([photo], client, 'project'))
  expect(await screen.findByText('1 photo imported')).toBeInTheDocument()
  expect(putUpload).not.toHaveBeenCalled()
  expect(vi.mocked(initUpload).mock.lastCall?.[1].sha256).toMatch(/^[0-9a-f]{64}$/)
})

it('sends JPEGs before RAW files, which show the same photos', async () => {
  show()
  await start(['1.CR3', '1.jpg', '2.CR3', '2.jpg', '3.jpg', '4.jpg'])
  expect(await screen.findByText('6 photos imported')).toBeInTheDocument()
  expect(vi.mocked(initUpload).mock.calls.map(([, { filename }]) => filename)).toEqual([
    '1.jpg',
    '2.jpg',
    '3.jpg',
    '4.jpg',
    '1.CR3',
    '2.CR3',
  ])
})

it('says which photos the library already had', async () => {
  vi.mocked(completeUpload).mockResolvedValueOnce({ status: 'DUPLICATE', assetId: 'old' })
  show()
  await start(['1.jpg', '2.jpg'])
  expect(await screen.findByText('2 photos imported')).toBeInTheDocument()
  expect(screen.getByText('1 of them was already in your library')).toBeInTheDocument()
})

it('adds photos to an import that is running, at most three at a time', async () => {
  let finish: (() => void)[] = []
  vi.mocked(putUpload).mockImplementation(
    () => new Promise((resolve) => finish.push(() => resolve({ ok: true, bytes: 1 })))
  )
  show()
  await start(['1.jpg', '2.jpg'])
  expect(screen.getByText('Importing 1 of 2')).toBeInTheDocument()
  await start(['3.jpg', '4.jpg'])
  expect(screen.getByText('Importing 1 of 4')).toBeInTheDocument()
  expect(putUpload).toHaveBeenCalledTimes(3)

  fireEvent.click(screen.getByRole('button', { name: 'Hide import' }))
  expect(screen.queryByRole('status')).toBeNull()
  while (finish.length) {
    const ready = finish
    finish = []
    await act(async () => ready.forEach((resolve) => resolve()))
  }
  expect(await screen.findByText('4 photos imported')).toBeInTheDocument()
})

it('goes on after the upload until the server has prepared all photos', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 4,
    originals: 'connected',
  })
  show()
  await start(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  expect(await screen.findByText('Preparing photos, 4 left')).toBeInTheDocument()

  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 1,
    originals: 'connected',
  })
  await act(async () => void (await client.refetchQueries()))
  expect(await screen.findByText('Preparing photos, 1 left')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')

  await act(async () => forgetImport())
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 0,
    originals: 'connected',
  })
  await act(async () => void (await client.refetchQueries()))
  expect(await screen.findByText('All photos are ready')).toBeInTheDocument()
})

it('shows photos that still wait after the page was loaded again', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: false,
    waiting: 7,
    originals: 'connected',
  })
  show()
  expect(await screen.findByText('7 photos waiting')).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).toBeNull()
})

it('says that photos wait for the drive with the originals', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 7,
    originals: 'not_connected',
  })
  show()
  expect(await screen.findByText('7 photos waiting')).toBeInTheDocument()
  expect(screen.getByText(/storage with the originals is not connected/)).toBeInTheDocument()
})

it('shows the next import although the one before was hidden', async () => {
  vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
  show()
  await start(['1.jpg'])
  fireEvent.click(screen.getByRole('button', { name: 'Hide import' }))
  expect(screen.queryByRole('status')).toBeNull()
  await act(async () => forgetImport())
  await start(['2.jpg'])
  expect(screen.getByText('Importing 1 of 1')).toBeInTheDocument()
})

it('names photos that could not be read until the user has closed it', async () => {
  localStorage.clear()
  const broken = [{ asset_id: 'x', name: 'IMG_7.jpg' }]
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 0,
    broken,
    originals: 'connected',
  })
  const { unmount } = show()
  expect(await screen.findByText('1 photo damaged')).toBeInTheDocument()
  expect(screen.getByText('IMG_7.jpg')).toBeInTheDocument()
  expect(screen.queryByText('All photos are ready')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Close import' }))
  expect(screen.queryByRole('status')).toBeNull()
  unmount()

  // Only news is shown again.
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 0,
    broken: [{ asset_id: 'y', name: 'IMG_8.jpg' }, ...broken],
    originals: 'connected',
  })
  client.clear()
  show()
  expect(await screen.findByText('IMG_8.jpg')).toBeInTheDocument()
  expect(screen.queryByText(/IMG_7/)).toBeNull()
})

it('shows the progress in the header, and more on request', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 363,
    originals: 'connected',
  })
  render(
    <QueryClientProvider client={client}>
      <header>
        <ProgressSlot />
      </header>
      <ImportStatus />
    </QueryClientProvider>
  )
  const button = await screen.findByRole('button', { name: 'Preparing photos, 363 left' })
  expect(button).toHaveTextContent('363 left')
  // Nothing covers the page by itself.
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(button)
  expect(screen.getByRole('status')).toHaveTextContent('you can close this page')
  fireEvent.click(screen.getByRole('button', { name: 'Hide import' }))
  expect(screen.queryByRole('status')).toBeNull()
  expect(button).toBeInTheDocument()
})

it('says at the beginning that the page has to stay open', async () => {
  vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
  render(
    <QueryClientProvider client={client}>
      <ProgressSlot />
      <ImportStatus />
    </QueryClientProvider>
  )
  vi.useFakeTimers()
  try {
    await start(['1.jpg'])
    expect(screen.getByRole('status')).toHaveTextContent('Keep this page open')
    act(() => void vi.advanceTimersByTime(7000))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: /^Importing 1 of 1/ })).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

it('does not say that everything is uploaded while another window sends photos', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 5,
    uploading: 3,
    originals: 'connected',
  })
  show()
  expect(await screen.findByText(/Another window or device is still uploading/)).toBeInTheDocument()
  expect(screen.queryByText(/Everything is uploaded/)).toBeNull()
})

const withHeader = () =>
  render(
    <QueryClientProvider client={client}>
      <header>
        <ProgressSlot />
      </header>
      <ImportStatus />
    </QueryClientProvider>
  )

it('says that the AI still looks at the photos', async () => {
  aiSays({ enabled: true, waiting: 6 })
  withHeader()
  const button = await screen.findByRole('button', { name: 'The AI looks at 6 photos' })
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(button)
  expect(screen.getByRole('status')).toHaveTextContent('suggested stars appear')
  aiSays({ enabled: true, waiting: 0 })
  await act(() => client.invalidateQueries({ queryKey: ['ai'] }))
  await waitFor(() => expect(screen.queryByRole('button', { name: /The AI looks/ })).toBeNull())
})

it.each([
  ['the photos themselves are not ready', { waiting: 3 }, {}],
  ['the AI is stopped', { waiting: 0 }, { problem: 'limit' }],
])('does not show the AI while %s', async (_, server, ai) => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    originals: 'connected',
    ...server,
  })
  aiSays({ enabled: true, waiting: 6, ...ai })
  withHeader()
  await act(async () => {
    await new Promise((done) => setTimeout(done, 50))
  })
  expect(screen.queryByRole('button', { name: /The AI looks/ })).toBeNull()
})
