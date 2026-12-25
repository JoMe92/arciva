import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fetchProcessingState } from '../../../shared/api/processing'
import { ProcessingNotice } from '../components/ProcessingNotice'

vi.mock('../../../shared/api/processing', async (original) => ({
  ...(await original<object>()),
  fetchProcessingState: vi.fn(),
}))

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProcessingNotice />
    </QueryClientProvider>
  )

beforeEach(() => vi.mocked(fetchProcessingState).mockReset())

it('says that nobody processes the photos', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: false,
    waiting: 1,
    originals: 'connected',
  })
  show()
  expect((await screen.findByRole('status')).textContent).toContain('not being processed')
})

it('says that the drive with the originals is gone', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 1,
    originals: 'not_connected',
  })
  show()
  expect((await screen.findByRole('status')).textContent).toContain('storage with the originals')
})

it('stays silent while the worker runs', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue({
    running: true,
    waiting: 1,
    originals: 'connected',
  })
  show()
  await waitFor(() => expect(fetchProcessingState).toHaveBeenCalled())
  expect(screen.queryByRole('status')).toBeNull()
})
