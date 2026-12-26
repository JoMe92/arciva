import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../../shared/api/galleryHost'
import GalleryHostSettings from '../GalleryHostSettings'

vi.mock('../../../shared/api/galleryHost', async (original) => ({
  ...(await original<object>()),
  fetchGalleryHost: vi.fn(),
  connectGalleryHost: vi.fn(),
  setUpAtFly: vi.fn(),
  disconnectGalleryHost: vi.fn(),
}))

const state = (patch: Partial<api.GalleryHost> = {}): api.GalleryHost => ({
  connected: false,
  address: null,
  problem: null,
  reached_at: null,
  setting_up: false,
  step: null,
  setup_error: null,
  ...patch,
})
const connected = { connected: true, address: 'https://my-photos.fly.dev' }
const TOKEN = 'a-token-that-is-only-for-tests'

function show(patch: Partial<api.GalleryHost> = {}) {
  vi.mocked(api.fetchGalleryHost).mockResolvedValue(state(patch))
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <GalleryHostSettings />
    </QueryClientProvider>
  )
  return client
}
beforeEach(() => vi.clearAllMocks())

it('sets the gallery host up, and forgets the token', async () => {
  vi.mocked(api.setUpAtFly).mockResolvedValue(state({ setting_up: true, step: 'volume' }))
  const client = show()
  const token = await screen.findByLabelText(/^Token of Fly.io/)
  expect(token).toHaveAttribute('type', 'password')
  fireEvent.change(token, { target: { value: `${TOKEN} ` } })
  fireEvent.change(screen.getByLabelText(/^Name of the address/), {
    target: { value: 'My-Photos' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Connect with Fly.io' }))
  expect(await screen.findByText('Creating the storage…')).toBeInTheDocument()
  expect(vi.mocked(api.setUpAtFly).mock.calls[0][0]).toEqual({
    token: TOKEN,
    name: 'my-photos',
    organisation: 'personal',
  })
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state)
    )
  ).not.toContain(TOKEN)
})

it('proposes the known name, and says why a setup failed', async () => {
  show({ ...connected, setup_error: 'Fly.io cannot be reached.' })
  expect(await screen.findByRole('alert')).toHaveTextContent('Fly.io cannot be reached.')
  fireEvent.click(screen.getByRole('button', { name: 'Update or connect again' }))
  expect(screen.getByLabelText(/^Name of the address/)).toHaveValue('my-photos')
})

it('disconnects without an answer only after a second question', async () => {
  vi.mocked(api.disconnectGalleryHost)
    .mockRejectedValueOnce(new Error('The gallery host cannot be reached.'))
    .mockResolvedValueOnce()
  show(connected)
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
  expect(api.disconnectGalleryHost).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Take all offline' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Forget the connection anyway' }))
  await waitFor(() =>
    expect(vi.mocked(api.disconnectGalleryHost).mock.calls.map(([force]) => force)).toEqual([
      false,
      true,
    ])
  )
})
