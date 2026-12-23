import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { changeNetworkAccess, fetchNetworkAccess } from '../../shared/api/network'
import NetworkSettings from '../NetworkSettings'

vi.mock('../../shared/api/network', () => ({
  fetchNetworkAccess: vi.fn(),
  changeNetworkAccess: vi.fn(),
}))

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NetworkSettings />
    </QueryClientProvider>
  )

beforeEach(() => vi.clearAllMocks())

it('opens Arciva to the network and says where', async () => {
  vi.mocked(fetchNetworkAccess).mockResolvedValue({ available: true, enabled: false, urls: [] })
  vi.mocked(changeNetworkAccess).mockResolvedValue({
    available: true,
    enabled: true,
    urls: ['http://192.168.1.5:8000'],
  })
  show()
  fireEvent.click(await screen.findByRole('switch', { name: 'Reachable in this network' }))
  expect(await screen.findByText('http://192.168.1.5:8000')).toBeInTheDocument()
  expect(vi.mocked(changeNetworkAccess).mock.calls[0][0]).toBe(true)
})

it('shows why it did not work', async () => {
  vi.mocked(fetchNetworkAccess).mockResolvedValue({ available: true, enabled: false, urls: [] })
  vi.mocked(changeNetworkAccess).mockRejectedValue(new Error('Port 8000 is used.'))
  show()
  fireEvent.click(await screen.findByRole('switch'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Port 8000 is used.')
  expect(screen.getByRole('switch')).not.toBeChecked()
})

it('is not there on a server', async () => {
  vi.mocked(fetchNetworkAccess).mockResolvedValue({ available: false, enabled: false, urls: [] })
  const { container } = show()
  await waitFor(() => expect(fetchNetworkAccess).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
})
