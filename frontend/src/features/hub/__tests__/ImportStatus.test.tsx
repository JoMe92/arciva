import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  beginUploads,
  completeUpload,
  initUpload,
  leaveUploads,
  putUpload,
  receivedBytes,
} from '../../../shared/api/uploads'
import { getAi } from '../../../shared/api/ai'
import { fetchHomeWaiting, HOME_WAITING_KEY } from '../../../shared/api/homeStorage'
import { fetchProcessingState } from '../../../shared/api/processing'
import ImportNotice from '../components/ImportNotice'
import ImportStatus from '../components/ImportStatus'
import ImportProgress from '../components/ImportProgress'
import {
  forgetImport,
  importPhotos,
  isExpected,
  pauseImport,
  readQueue,
  resumeImport,
  retryImport,
  setImportOwner,
  startImport,
  stopImport,
} from '../importPhotos'
import { ProgressSlot } from '../progressSlot'

vi.mock('../../../shared/api/uploads', () => ({
  beginUploads: vi.fn(),
  initDirectUpload: vi.fn(),
  initUpload: vi.fn(),
  leaveUploads: vi.fn(),
  putUpload: vi.fn(),
  receivedBytes: vi.fn(),
  completeUpload: vi.fn(),
}))
vi.mock('../../../shared/api/processing', async (original) => ({
  ...(await original<object>()),
  fetchProcessingState: vi.fn(),
}))
vi.mock('../../../shared/api/homeStorage', async (original) => ({
  ...(await original<object>()),
  fetchHomeWaiting: vi.fn(),
}))
vi.mock('../../../shared/api/ai', () => ({ getAi: vi.fn() }))

const client = new QueryClient()
const file = (name: string) => new File([name], name, { type: 'image/jpeg' })
/** Like `App`: the news above the page, the header with its place for the ring, and the ring. */
const show = (path = '/') =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ImportNotice />
      </MemoryRouter>
      <header>
        <ProgressSlot />
        <button type="button">Menu</button>
      </header>
      <ImportStatus />
    </QueryClientProvider>
  )
const ring = (name: string | RegExp) => screen.findByRole('button', { name })
/** Presses the ring and returns what opens from it. */
const openRing = async (name: string | RegExp) => {
  fireEvent.click(await ring(name))
  return within(screen.getByRole('dialog'))
}
const start = (names: string[]) => act(async () => startImport(names.map(file), client, 'project'))
// The desktop window asks the same question as the browser, without leaving the page.
const canClose = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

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
  vi.mocked(beginUploads)
    .mockReset()
    .mockImplementation((files, projectId) =>
      Promise.all(
        files.map(async (info) => {
          const upload = await initUpload(projectId!, info)
          return upload.known ? { existingId: upload.assetId } : { upload }
        })
      )
    )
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

  // Above the page, where it covers nothing, and in the ring.
  const news = within(await screen.findByRole('alert'))
  expect(news.getByText('1 photo not imported')).toBeInTheDocument()
  expect(news.getByText(/^1\.jpg\. /)).toBeInTheDocument()
  expect(await ring('1 photo not imported')).toBeInTheDocument()
  expect(completeUpload).toHaveBeenCalledTimes(4)

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
  expect(await ring('1 photo imported')).toBeInTheDocument()
  expect(completeUpload).toHaveBeenLastCalledWith('1.jpg', 't')
  // No second, empty photo in the project.
  expect(initUpload).toHaveBeenCalledTimes(5)
  // Only the rest is sent.
  expect(vi.mocked(putUpload).mock.lastCall?.[4]).toBe(3)
})

it('tells the server which photos no longer come when the page is closed', async () => {
  vi.mocked(leaveUploads).mockReset().mockResolvedValue(undefined)
  const sent: (() => void)[] = []
  vi.mocked(putUpload).mockImplementation(
    () => new Promise((resolve) => sent.push(() => resolve({ ok: true, bytes: 1 })))
  )
  show()
  await start(['1.jpg', '2.jpg'])
  await waitFor(() => expect(sent).toHaveLength(2))
  expect(isExpected('2.jpg')).toBe(true)
  await act(async () => sent[0]())
  await waitFor(() => expect(completeUpload).toHaveBeenCalledTimes(1))
  window.dispatchEvent(new Event('pagehide'))
  expect(leaveUploads).toHaveBeenCalledExactlyOnceWith(['2.jpg'])

  await act(async () => sent[1]())
  await ring('2 photos imported')
  window.dispatchEvent(new Event('pagehide'))
  expect(leaveUploads).toHaveBeenCalledTimes(1)
  expect(isExpected('2.jpg')).toBe(false)
})

it('keeps uploading when the user decides to keep the window open', async () => {
  vi.mocked(leaveUploads).mockClear()
  let finish!: () => void
  vi.mocked(putUpload).mockImplementationOnce(
    () => new Promise((resolve) => (finish = () => resolve({ ok: true, bytes: 1 })))
  )
  show()
  expect(canClose()).toBe(true)
  await start(['1.jpg'])
  await waitFor(() => expect(putUpload).toHaveBeenCalledOnce())
  expect(canClose()).toBe(false)
  expect(canClose()).toBe(false)
  expect(leaveUploads).not.toHaveBeenCalled()
  expect(isExpected('1.jpg')).toBe(true)

  await act(async () => finish())
  await ring('1 photo imported')
  expect(completeUpload).toHaveBeenCalledExactlyOnceWith('1.jpg', 't')
  expect(canClose()).toBe(true)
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
  expect(await ring('1 photo imported')).toBeInTheDocument()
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
  show()
  const photo = file('1.jpg')
  photo.arrayBuffer = async () => new TextEncoder().encode('1.jpg').buffer as ArrayBuffer
  await act(async () => startImport([photo], client, 'project'))
  expect(await ring('1 photo was already here')).toBeInTheDocument()
  expect(putUpload).not.toHaveBeenCalled()
  expect(completeUpload).not.toHaveBeenCalled()
  expect(vi.mocked(initUpload).mock.lastCall?.[1].sha256).toMatch(/^[0-9a-f]{64}$/)
})

it('keeps foreground imports in order within each group and leaves the selection alone', async () => {
  const names = ['1.CR3', '1.jpg', '2.CR3', '2.jpg', '3.jpg', '4.jpg']
  const selected = names.map(file)
  // Skip asynchronous checksums so the calls show exactly when a worker took a file.
  for (const photo of selected) vi.spyOn(photo, 'size', 'get').mockReturnValue(101 * 1024 * 1024)
  const progress: number[] = []
  expect(
    await importPhotos(selected, {
      projectId: 'project',
      onProgress: (done) => progress.push(done),
    })
  ).toEqual([])
  expect(selected.map(({ name }) => name)).toEqual(names)
  expect(progress).toEqual([1, 2, 3, 4, 5, 6])
  expect(vi.mocked(initUpload).mock.calls.map(([, { filename }]) => filename)).toEqual([
    '1.jpg',
    '2.jpg',
    '3.jpg',
    '4.jpg',
    '1.CR3',
    '2.CR3',
  ])
})

it('sends JPEGs before RAW files, which show the same photos', async () => {
  show()
  await start(['1.CR3', '1.jpg', '2.CR3', '2.jpg', '3.jpg', '4.jpg'])
  expect(await ring('6 photos imported')).toBeInTheDocument()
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
  const details = await openRing('1 photo imported')
  expect(details.getByText('1 more was already in your library')).toBeInTheDocument()
})

it.each([true, false])(
  'counts two copies of a new file as one photo (finished with the file: %s)',
  async (atOnce) => {
    // The first one still waits for the worker, so the answer is not "DUPLICATE".
    const merged = { status: 'QUEUED', assetId: '1.jpg' }
    if (atOnce) {
      vi.mocked(putUpload)
        .mockResolvedValueOnce({ ok: true, bytes: 1, status: 'QUEUED' })
        .mockResolvedValueOnce({ ok: true, bytes: 1, ...merged })
    } else vi.mocked(completeUpload).mockImplementation(async () => merged)
    show()
    await start(['1.jpg', 'copy of 1.jpg'])
    const details = await openRing('1 photo imported')
    expect(details.getByText('1 more was already in your library')).toBeInTheDocument()
  }
)

it('does not call photos imported that were already here', async () => {
  vi.mocked(completeUpload).mockResolvedValue({ status: 'DUPLICATE', assetId: 'old' })
  show()
  await start(['1.jpg', '2.jpg'])
  const details = await openRing('2 photos were already here')
  expect(details.getByText('They are in your library and in the project.')).toBeInTheDocument()
})

it('adds photos to an import that is running, at most three at a time', async () => {
  let finish: (() => void)[] = []
  vi.mocked(putUpload).mockImplementation(
    () => new Promise((resolve) => finish.push(() => resolve({ ok: true, bytes: 1 })))
  )
  show()
  await start(['1.jpg', '2.jpg'])
  expect(await ring('Importing 1 of 2')).toBeInTheDocument()
  await start(['3.jpg', '4.jpg'])
  expect(await ring('Importing 1 of 4')).toBeInTheDocument()
  expect(putUpload).toHaveBeenCalledTimes(3)

  while (finish.length) {
    const ready = finish
    finish = []
    await act(async () => ready.forEach((resolve) => resolve()))
  }
  expect(await ring('4 photos imported')).toBeInTheDocument()
})

it('goes on after the upload until the server has prepared all photos', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 4,
    originals: 'connected',
  })
  show()
  await start(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
  await openRing('Preparing photos, 4 left')

  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 1,
    originals: 'connected',
  })
  await act(async () => void (await client.refetchQueries()))
  expect(await screen.findByText('Preparing photos, 1 left')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveValue(75)

  await act(async () => forgetImport())
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 0,
    originals: 'connected',
  })
  await act(async () => void (await client.refetchQueries()))
  const ready = await ring('All photos are ready')
  // The check mark says it on a phone, and it is read out.
  expect(ready.querySelector('[data-sign=done]')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('All photos are ready')
})

it('shows photos that still wait after the page was loaded again', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: false,
    waiting: 7,
    originals: 'connected',
  })
  show()
  const details = await openRing('7 photos waiting')
  expect(details.getByText(/server is not processing photos/)).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).toBeNull()
})

it('says that photos wait for the drive with the originals', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 7,
    originals: 'not_connected',
  })
  show()
  const details = await openRing('7 photos waiting')
  expect(details.getByText(/storage with the originals is not connected/)).toBeInTheDocument()
})

it('does not say that all photos are ready when one is damaged', async () => {
  localStorage.clear()
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 0,
    broken: [{ asset_id: 'x', name: 'IMG_7.jpg' }],
    originals: 'connected',
  })
  show()
  await start(['1.jpg'])
  await act(async () => forgetImport())
  await act(async () => void (await client.refetchQueries()))
  expect(screen.queryByRole('button', { name: 'All photos are ready' })).toBeNull()
})

it('never opens by itself, and says that closing it does not end the import', async () => {
  vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
  show()
  await start(['1.jpg', '2.jpg'])
  const button = await ring('Importing 1 of 2')
  expect(button).toHaveTextContent('2 left')
  expect(button).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('dialog')).toBeNull()

  const details = await openRing('Importing 1 of 2')
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(details.getByText(/the import continues while this is closed/)).toBeInTheDocument()
  expect(details.getByText(/keep Arciva open until all photos are imported/)).toBeInTheDocument()
  // An "×" beside a running import looks as if it stopped it.
  expect(details.getAllByRole('button').map((each) => each.textContent)).toEqual(['Show queue'])

  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(button).toHaveFocus()
  expect(button).toHaveTextContent('2 left')

  const beside = await openRing('Importing 1 of 2')
  expect(beside.getByText('Importing 1 of 2')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('dialog').parentElement!)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(button).toHaveFocus()
})

it('closes when the page changes, and stays closed on the next one', async () => {
  vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
  const page = (name: string) => (
    <QueryClientProvider client={client}>
      <header key={name}>
        <ProgressSlot />
      </header>
      <ImportStatus />
    </QueryClientProvider>
  )
  const { rerender } = render(page('library'))
  await start(['1.jpg'])
  await openRing('Importing 1 of 1')
  rerender(page('project'))
  expect(await ring('Importing 1 of 1')).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps the end of an import while somebody reads it', async () => {
  vi.useFakeTimers()
  try {
    show()
    await start(['1.jpg'])
    await act(() => vi.advanceTimersByTimeAsync(1000))
    fireEvent.click(screen.getByRole('button', { name: '1 photo imported' }))
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(screen.getByRole('dialog')).toHaveTextContent('1 photo imported')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await act(() => vi.advanceTimersByTimeAsync(9000))
    expect(screen.queryByRole('button', { name: '1 photo imported' })).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('keeps failed photos in the ring when the news about them is closed', async () => {
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Too large'))
  show()
  await start(['1.jpg', '2.jpg'])
  const news = within(await screen.findByRole('alert'))
  fireEvent.click(news.getByRole('button', { name: 'Close message' }))
  expect(screen.queryByRole('alert')).toBeNull()
  const details = await openRing('1 photo not imported')
  expect(details.getByText('1.jpg')).toBeInTheDocument()
  expect(details.getByText('Too large')).toBeInTheDocument()
  // To give them up has words of its own.
  fireEvent.click(details.getByRole('button', { name: 'Do not import' }))
  expect(screen.queryByRole('button', { name: '1 photo not imported' })).toBeNull()
})

it('shows news about an import only where its photos are', async () => {
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Too large'))
  show('/map')
  await start(['1.jpg'])
  expect(await ring('1 photo not imported')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('does not say that everything is uploaded while another window sends photos', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 5,
    uploading: 3,
    originals: 'connected',
  })
  show()
  await openRing('Preparing photos, 5 left')
  expect(screen.getByText(/Another window or device is still importing/)).toBeInTheDocument()
  expect(screen.queryByText(/All photos have arrived/)).toBeNull()
})

it('says that the AI still looks at the photos', async () => {
  aiSays({ enabled: true, waiting: 6 })
  show()
  const details = await openRing('The AI looks at 6 photos')
  expect(details.getByText(/suggested stars appear/)).toBeInTheDocument()
  expect(details.queryByRole('button')).toBeNull()
  // The same as for the import.
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await ring('The AI looks at 6 photos')).toHaveFocus()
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
  show()
  await act(async () => {
    await new Promise((done) => setTimeout(done, 50))
  })
  expect(screen.queryByRole('button', { name: /The AI looks/ })).toBeNull()
})

const inTheFolder = (path: string) => {
  const photo = file(path.split('/').pop()!)
  Object.defineProperty(photo, 'webkitRelativePath', { value: path })
  return photo
}

it('keeps the failed upload and its reason in the queue, then retries only that file', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(putUpload).mockRejectedValueOnce(new Error('Too large'))
    show()
    await start(['1.jpg', '2.jpg'])
    await act(() => vi.advanceTimersByTimeAsync(1000))
    fireEvent.click(screen.getByRole('button', { name: 'Show queue' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Import queue' }))
    expect(dialog.queryByText('All have arrived.')).toBeNull()
    expect(dialog.getByRole('alert')).toHaveTextContent('1 photo not imported')
    expect(dialog.getByText('Too large')).toBeInTheDocument()
    expect(dialog.queryByText(/Nothing is lost if you close Arciva/)).toBeNull()
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Try again' })))
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(completeUpload).toHaveBeenCalledTimes(2)
    expect(completeUpload).toHaveBeenLastCalledWith('1.jpg', 't')
    expect(dialog.getByText('All have arrived.')).toBeInTheDocument()
    expect(dialog.queryByRole('alert')).toBeNull()
    expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Done' }))
    await act(() => vi.advanceTimersByTimeAsync(9000))
    expect(screen.queryByRole('button', { name: '1 photo imported' })).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('lets the user reach every failed file, reason and folder in a large queue', async () => {
  vi.mocked(beginUploads).mockImplementation(async (files) =>
    files.map(({ filename }) => ({ error: `Cannot upload ${filename}`, status: 400 }))
  )
  show()
  const photos = Array.from({ length: 201 }, (_, i) => inTheFolder(`folder-${i}/${i}.jpg`))
  await act(async () => startImport(photos, client))
  const details = await openRing('201 photos not imported')
  fireEvent.click(details.getByRole('button', { name: 'Show queue' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Import queue' }))
  expect(dialog.queryByText('All have arrived.')).toBeNull()
  const failed = dialog.getByRole('list', { name: 'Failed uploads' })
  expect(failed.children).toHaveLength(100)
  fireEvent.click(dialog.getByRole('button', { name: /Show more failed uploads/ }))
  fireEvent.click(dialog.getByRole('button', { name: /Show more failed uploads/ }))
  expect(failed.children).toHaveLength(201)
  expect(within(failed).getByText('folder-200/200.jpg').closest('li')).toHaveTextContent(
    'Cannot upload 200.jpg'
  )
  const folders = dialog.getByRole('list', { name: 'Folders' })
  expect(folders.children).toHaveLength(200)
  fireEvent.click(dialog.getByRole('button', { name: /Show more folders/ }))
  expect(folders.children).toHaveLength(201)
  expect(within(folders).getByText('folder-200').closest('li')).toHaveTextContent('1 failed')
})

it('appends to a paused import without recounting old files and keeps folder snapshots', async () => {
  const raw = inTheFolder('May/1.CR3')
  const size = vi.spyOn(raw, 'size', 'get')
  const photos = Array.from({ length: 1000 }, (_, i) => inTheFolder(`May/${i}.jpg`))
  await act(async () => {
    startImport([raw, ...photos], client, 'project')
    pauseImport()
  })
  await waitFor(() => expect(isExpected('0.jpg')).toBe(true))
  expect(isExpected('1.CR3')).toBe(false)
  const paused = readQueue()
  size.mockClear()
  startImport([inTheFolder('May/more.jpg')], client, 'project')
  startImport([inTheFolder('June/2.CR3')], client, 'project')
  expect(size).not.toHaveBeenCalled()
  expect(readQueue()).toMatchObject({
    waiting: 1003,
    next: ['0.jpg', '1.jpg', '2.jpg', '3.jpg', '4.jpg'],
    folders: [
      { name: 'May', total: 1002, done: 0, failed: 0 },
      { name: 'June', total: 1, done: 0, failed: 0 },
    ],
  })

  // Only the three already announced carry on. A retry counts the failed photo once.
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Network error'))
  await act(async () => stopImport())
  expect(readQueue().folders).toEqual([{ name: 'May', total: 3, done: 2, failed: 1 }])
  await act(async () => retryImport(client))
  expect(readQueue().folders).toEqual([{ name: 'May', total: 1, done: 1, failed: 0 }])
  expect(paused.folders).toEqual([{ name: 'May', total: 1001, done: 0, failed: 0 }])
})

it('keeps new JPEGs behind earlier JPEGs but ahead of waiting RAWs across projects', async () => {
  await act(async () => {
    startImport(['1.CR3', '1.jpg', '2.jpg', '3.jpg', '4.jpg'].map(file), client, 'first')
    pauseImport()
  })
  await waitFor(() => expect(isExpected('1.jpg')).toBe(true))
  startImport(['5.mp4', '5.jpg'].map(file), client, 'second')
  expect(readQueue().next).toEqual(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'])
  await act(async () => resumeImport())
  await waitFor(() => expect(readQueue().folders[0]?.done).toBe(7))
  expect(vi.mocked(initUpload).mock.calls.map(([id, { filename }]) => [id, filename])).toEqual([
    ['first', '1.jpg'],
    ['first', '2.jpg'],
    ['first', '3.jpg'],
    ['first', '4.jpg'],
    ['second', '5.jpg'],
    ['first', '1.CR3'],
    ['second', '5.mp4'],
  ])
})

it('shows the whole queue by folders, pauses it and goes on', async () => {
  const finish: (() => void)[] = []
  vi.mocked(putUpload).mockImplementation(
    () => new Promise((resolve) => finish.push(() => resolve({ ok: true, bytes: 1 })))
  )
  show()
  const photos = Array.from({ length: 1200 }, (_, index) =>
    inTheFolder(`2026/${index < 900 ? '05' : '06'}/${index}.jpg`)
  )
  await act(async () => startImport(photos, client, 'project'))
  // How many wait can be seen without opening anything.
  expect(screen.getByRole('button', { name: /^Importing 1 of 1,200/ })).toHaveTextContent(
    '1,200 left'
  )

  const details = await openRing(/^Importing/)
  fireEvent.click(details.getByRole('button', { name: 'Show queue' }))
  let dialog = within(screen.getByRole('dialog', { name: 'Import queue' }))
  expect(dialog.getByText(/^0 of 1,200 photos/)).toBeInTheDocument()
  expect(dialog.getByText('0 of 900')).toBeInTheDocument()
  expect(dialog.getByText('0 of 300')).toBeInTheDocument()

  fireEvent.click(dialog.getByRole('button', { name: 'Pause' }))
  const sent = finish.length
  await act(async () => finish.splice(0).forEach((resolve) => resolve()))
  expect(putUpload).toHaveBeenCalledTimes(sent)
  expect(dialog.getByText(/^Paused/)).toBeInTheDocument()
  expect(canClose()).toBe(false)
  fireEvent.keyDown(dialog.getByRole('button', { name: 'Go on' }), { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click((await openRing(/^Import paused/)).getByRole('button', { name: 'Show queue' }))
  dialog = within(screen.getByRole('dialog', { name: 'Import queue' }))
  expect(dialog.getByText(/^\d+ of 1,200 photos/)).toBeInTheDocument()
  await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Go on' })))
  expect(vi.mocked(putUpload).mock.calls.length).toBeGreaterThan(sent)

  fireEvent.click(dialog.getByRole('button', { name: 'Stop import' }))
  // Only the few that the server already expects still follow.
  while (finish.length) await act(async () => finish.splice(0).forEach((resolve) => resolve()))
  const arrived = vi.mocked(putUpload).mock.calls.length
  expect(arrived).toBeLessThan(50)
  expect(await ring(`${arrived} photos imported`)).toBeInTheDocument()
  expect(canClose()).toBe(true)
})

it('waits for a server that does not answer instead of giving up all photos', async () => {
  vi.useFakeTimers()
  try {
    show()
    vi.mocked(putUpload).mockRejectedValue(new Error('Network error'))
    vi.mocked(fetchProcessingState).mockRejectedValue(new TypeError('Failed to fetch'))
    await start(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg', '6.jpg', '7.jpg'])
    await act(() => vi.advanceTimersByTimeAsync(6000))
    // It goes on by itself, so the ring is enough.
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Import paused, 7 left' }))
    expect(screen.getByText(/The server does not answer/)).toBeInTheDocument()

    vi.mocked(putUpload).mockResolvedValue({ ok: true, bytes: 1 })
    vi.mocked(fetchProcessingState).mockResolvedValue({
      running: true,
      waiting: 0,
      originals: 'connected',
    })
    await act(() => vi.advanceTimersByTimeAsync(6000))
    expect(screen.getByRole('button', { name: '7 photos imported' })).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

it('stops when the disk is full, and says so once', async () => {
  const full = Object.assign(new Error('The server has too little free space.'), { status: 507 })
  vi.mocked(initUpload).mockRejectedValue(full)
  show()
  await start(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg', '6.jpg', '7.jpg'])
  expect(await screen.findByRole('alert')).toHaveTextContent('Import paused, 7 left')
  expect(await ring('Import paused, 7 left')).toBeInTheDocument()
  expect(screen.getByText(/too little free space/)).toBeInTheDocument()
  // Smaller photos could still fit, so it asks twice.
  expect(beginUploads).toHaveBeenCalledTimes(2)
})

it('sends what still fits when there is no space for a large file', async () => {
  const none = { error: 'The space for this account is used up.', status: 507 }
  vi.mocked(beginUploads).mockImplementation(async (files) => {
    if (files.every(({ filename }) => filename === 'large.mp4'))
      throw Object.assign(new Error(none.error), { status: 507 })
    return files.map(({ filename }) =>
      filename === 'large.mp4'
        ? none
        : { upload: { assetId: filename, uploadToken: 't', maxBytes: 1, known: false } }
    )
  })
  show()
  await start(['large.mp4', '1.CR3', '2.CR3', '3.CR3', '4.CR3', '5.CR3'])
  expect(await screen.findByRole('alert')).toHaveTextContent('Import paused, 1 left')
  expect(await ring('Import paused, 1 left')).toBeInTheDocument()
  expect(screen.getByText(/The space for this account is used up/)).toBeInTheDocument()
  expect(putUpload).toHaveBeenCalledTimes(5)

  // Space was made meanwhile.
  vi.mocked(beginUploads).mockResolvedValue([
    { upload: { assetId: 'large', uploadToken: 't', maxBytes: 1, known: false } },
  ])
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
  expect(await ring('6 photos imported')).toBeInTheDocument()
})

it('announces photos once more when the request got lost', async () => {
  vi.mocked(beginUploads).mockRejectedValueOnce(new TypeError('Failed to fetch'))
  show()
  await start(['1.jpg', '2.jpg', '3.jpg'])
  expect(await ring('3 photos imported')).toBeInTheDocument()
})

it('waits for the login of the same account, and is gone for another one', async () => {
  const finish: (() => void)[] = []
  vi.mocked(putUpload).mockImplementation(
    () => new Promise((resolve) => finish.push(() => resolve({ ok: true, bytes: 1 })))
  )
  const login = (id: string | null) => act(async () => setImportOwner(id))
  const sendAll = () => act(async () => finish.splice(0).forEach((resolve) => resolve()))
  await login('me')
  show()
  await start(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'])
  await login(null)
  await sendAll()
  expect(putUpload).toHaveBeenCalledTimes(3)

  await login('me')
  expect(screen.getByRole('alert')).toHaveTextContent('Import paused, 2 left')
  expect(screen.getByText(/You were logged out/)).toBeInTheDocument()

  await login(null)
  await login('other')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull()
  await start(['of the other.jpg'])
  await sendAll()
  expect(vi.mocked(putUpload).mock.calls.map(([assetId]) => assetId)).toEqual([
    '1.jpg',
    '2.jpg',
    '3.jpg',
    'of the other.jpg',
  ])
})

it('lets the screen turn off while it is paused', async () => {
  const release = vi.fn(async () => {})
  const request = vi.fn(async () => ({ release }))
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
  try {
    vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
    show()
    await start(['1.jpg'])
    expect(request).toHaveBeenCalledTimes(1)
    fireEvent.click((await openRing(/^Importing/)).getByRole('button', { name: 'Show queue' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Import queue' }))
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Pause' })))
    expect(release).toHaveBeenCalledTimes(1)
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Go on' })))
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    Reflect.deleteProperty(navigator, 'wakeLock')
  }
})

it('leaves the queue open when the first photos replace the empty page', async () => {
  vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
  const page = (empty: boolean) => (
    <QueryClientProvider client={client}>
      {empty ? <ImportProgress /> : null}
      <ImportStatus />
    </QueryClientProvider>
  )
  const { rerender } = render(page(true))
  await start(['1.jpg', '2.jpg'])
  fireEvent.click(screen.getByRole('button', { name: 'Show queue' }))
  expect(screen.getByRole('dialog', { name: 'Import queue' })).toBeInTheDocument()
  rerender(page(false))
  const dialog = within(screen.getByRole('dialog', { name: 'Import queue' }))
  expect(dialog.getByText('Closing the queue does not stop the import.')).toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Hide queue' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps the failed upload visible while the empty library waits for previews', async () => {
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Too large'))
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 1,
    originals: 'connected',
  })
  render(
    <QueryClientProvider client={client}>
      <ImportProgress />
    </QueryClientProvider>
  )
  await start(['1.jpg', '2.jpg'])
  expect(await screen.findByRole('heading', { name: 'Preparing 1 photo' })).toBeInTheDocument()
  expect(screen.queryByText(/All photos have arrived/)).toBeNull()
  expect(screen.getByText('1 photo not imported')).toBeInTheDocument()
})

it('fills the empty page until the first photos are there', async () => {
  vi.mocked(putUpload).mockReturnValue(new Promise(() => {}))
  render(
    <QueryClientProvider client={client}>
      <ImportProgress />
    </QueryClientProvider>
  )
  await start(['1.jpg', '2.jpg'])
  expect(screen.getByRole('heading', { name: 'Importing 2 photos' })).toBeInTheDocument()
  expect(screen.getByText('0 of 2 uploaded')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Show queue' })).toBeInTheDocument()
})
