import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  changeNetworkAccess,
  fetchNetworkAccess,
  type NetworkAccess,
} from '../../shared/api/network'
import NetworkSettings from '../NetworkSettings'

const user = vi.hoisted(() => ({ is_owner: true }))
vi.mock('../../features/auth/AuthContext', () => ({ useAuth: () => ({ user }) }))
vi.mock('../../shared/api/network', () => ({
  fetchNetworkAccess: vi.fn(),
  changeNetworkAccess: vi.fn(),
}))

const CLOSED: NetworkAccess = { available: true, enabled: false, scope: null, urls: [] }
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NetworkSettings />
    </QueryClientProvider>
  )

beforeEach(() => {
  vi.clearAllMocks()
  user.is_owner = true
  vi.mocked(fetchNetworkAccess).mockResolvedValue(CLOSED)
})

it.each([
  [/My devices with Tailscale/, 'tailscale'],
  [/This home network/, 'home'],
] as const)('opens Arciva to %s and says where', async (name, scope) => {
  const urls = ['http://192.168.1.5:8000']
  vi.mocked(changeNetworkAccess).mockResolvedValue({ ...CLOSED, enabled: true, scope, urls })
  show()
  expect(await screen.findByRole('radio', { name: /Only this computer/ })).toBeChecked()
  fireEvent.click(screen.getByRole('radio', { name }))
  expect(await screen.findByText(urls[0])).toBeInTheDocument()
  expect(vi.mocked(changeNetworkAccess).mock.calls[0][0]).toBe(scope)
  expect(screen.getByRole('radio', { name })).toBeChecked()
})

it('closes it again', async () => {
  vi.mocked(fetchNetworkAccess).mockResolvedValue({ ...CLOSED, enabled: true, scope: 'home' })
  vi.mocked(changeNetworkAccess).mockResolvedValue(CLOSED)
  show()
  expect(await screen.findByText(/not in the home network/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: /Only this computer/ }))
  await waitFor(() => expect(vi.mocked(changeNetworkAccess).mock.calls[0]?.[0]).toBeNull())
})

it('shows why it did not work', async () => {
  vi.mocked(changeNetworkAccess).mockRejectedValue(new Error('Port 8000 is used.'))
  show()
  fireEvent.click(await screen.findByRole('radio', { name: /home network/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Port 8000 is used.')
  expect(screen.getByRole('radio', { name: /Only this computer/ })).toBeChecked()
})

it.each([
  ['on a server', { ...CLOSED, available: false }, true],
  ['for others than the owner', CLOSED, false],
])('is not there %s', async (_, state, isOwner) => {
  user.is_owner = isOwner
  vi.mocked(fetchNetworkAccess).mockResolvedValue(state)
  const { container } = show()
  await waitFor(() => expect(fetchNetworkAccess).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
})
