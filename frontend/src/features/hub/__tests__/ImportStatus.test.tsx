import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { completeUpload, initUpload, putUpload } from '../../../shared/api/uploads'
import { fetchProcessingState } from '../../../shared/api/processing'
import ImportStatus from '../components/ImportStatus'
import { forgetImport, startImport } from '../importPhotos'

vi.mock('../../../shared/api/uploads', () => ({
  initDirectUpload: vi.fn(),
  initUpload: vi.fn(),
  putUpload: vi.fn(),
  completeUpload: vi.fn(),
}))
vi.mock('../../../shared/api/processing', () => ({ fetchProcessingState: vi.fn() }))

const client = new QueryClient()
const file = (name: string) => new File([name], name, { type: 'image/jpeg' })
const show = () =>
  render(
    <QueryClientProvider client={client}>
      <ImportStatus />
    </QueryClientProvider>
  )
const start = (names: string[]) => act(async () => startImport(names.map(file), client, 'project'))

beforeEach(() => {
  client.clear()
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
    }))
  vi.mocked(putUpload).mockReset().mockResolvedValue({ ok: true, bytes: 1 })
  vi.mocked(completeUpload).mockReset().mockResolvedValue({ status: 'QUEUED' })
})
afterEach(() => act(async () => forgetImport()))

it('imports the other photos when one fails, and goes on with it afterwards', async () => {
  vi.mocked(putUpload).mockRejectedValueOnce(new Error('Network error'))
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
