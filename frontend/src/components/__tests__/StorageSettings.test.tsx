import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { fetchStorageSpace } from '../../shared/api/storageSpace'
import StorageSettings from '../StorageSettings'

vi.mock('../../shared/api/storageSpace', () => ({ fetchStorageSpace: vi.fn() }))

const GB = 1024 ** 3
const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StorageSettings />
    </QueryClientProvider>
  )

it('shows the space and how many photos fit', async () => {
  vi.mocked(fetchStorageSpace).mockResolvedValue({
    total_bytes: 400 * GB,
    used_bytes: 300 * GB,
    free_bytes: 100 * GB,
    photo_bytes: 20 * 1024 ** 2,
    photos_left: 5000,
  })
  show()
  expect(await screen.findByText('300 GB of 400 GB used')).toBeInTheDocument()
  expect(screen.getByText('100 GB free')).toBeInTheDocument()
  expect(screen.getByText(/Room for about 5,000 more photos/)).toBeInTheDocument()
  expect(screen.getByRole('progressbar', { name: 'Used storage' })).toHaveAttribute(
    'value',
    String(300 * GB)
  )
  expect(screen.queryByText(/almost full/)).toBeNull()
})

it('warns when little is left, and does not guess without photos', async () => {
  vi.mocked(fetchStorageSpace).mockResolvedValue({
    total_bytes: 400 * GB,
    used_bytes: 398 * GB,
    free_bytes: 2 * GB,
    photo_bytes: null,
    photos_left: null,
  })
  show()
  expect(await screen.findByText(/almost full/)).toBeInTheDocument()
  expect(screen.queryByText(/Room for/)).toBeNull()
})

it('says when the disk cannot be read', async () => {
  vi.mocked(fetchStorageSpace).mockRejectedValue(new Error('The disk cannot be read.'))
  show()
  expect(await screen.findByRole('alert')).toHaveTextContent('The disk cannot be read.')
})
