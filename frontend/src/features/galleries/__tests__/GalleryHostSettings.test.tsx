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
  fetchGalleryHostImage: vi.fn(),
  fetchGallerySpace: vi.fn(),
  limitGalleryDay: vi.fn(),
  enlargeGalleryHost: vi.fn(),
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
const GB = 1000 ** 3
const SPACE = { total_bytes: GB, free_bytes: 0.4 * GB, day_bytes: 2 * GB, sent_bytes: 0 }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchGalleryHostImage).mockResolvedValue({ state: 'ready' })
  vi.mocked(api.fetchGallerySpace).mockResolvedValue(SPACE)
})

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
    existing: false,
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

it('protects the destination and Cancel while reconnecting the gallery host', async () => {
  let fail!: () => void
  vi.mocked(api.connectGalleryHost).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = () => reject(new Error('Cannot connect'))
      })
  )
  show(connected)
  fireEvent.click(await screen.findByRole('button', { name: 'Update or connect again' }))
  fireEvent.click(screen.getByRole('radio', { name: /^Another server/ }))
  const key = screen.getByLabelText('Key of the gallery host')
  fireEvent.change(key, { target: { value: TOKEN } })
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
  await screen.findByRole('button', { name: 'Connecting…' })
  const way = screen.getByRole('radio', { name: /^Set up a new gallery host/ })
  expect(way).toBeDisabled()
  expect(key).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  fail()
  await screen.findByText('Cannot connect')
  expect(way).toBeEnabled()
  expect(key).toHaveValue(TOKEN)
})

it('proposes the known name, and says why a setup failed', async () => {
  show({ ...connected, setup_error: 'Fly.io cannot be reached.' })
  expect(await screen.findByRole('alert')).toHaveTextContent('Fly.io cannot be reached.')
  fireEvent.click(screen.getByRole('button', { name: 'Update or connect again' }))
  // Whoever is connected already has one, and a token for it alone is enough.
  expect(screen.getByRole('radio', { name: /^I have a gallery host already/ })).toBeChecked()
  expect(screen.getByLabelText(/^Name of your gallery host/)).toHaveValue('my-photos')
  expect(
    screen.getByText('fly tokens create deploy --app my-photos --expiry 1h')
  ).toBeInTheDocument()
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

it('says that nothing can be set up before it asks for a token', async () => {
  vi.mocked(api.fetchGalleryHostImage).mockResolvedValue({ state: 'missing' })
  vi.mocked(api.setUpAtFly).mockResolvedValue(state({ setting_up: true }))
  show()
  expect(await screen.findByText(/you need no token yet/)).toBeInTheDocument()
  expect(screen.queryByLabelText(/^Token of Fly.io/)).not.toBeInTheDocument()

  // One that is there already keeps its version.
  fireEvent.click(screen.getByRole('radio', { name: /^I have a gallery host already/ }))
  expect(screen.getByText(/keeps the one it has/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/^Name of your gallery host/), {
    target: { value: 'my-photos' },
  })
  fireEvent.change(screen.getByLabelText(/^Token of Fly.io/), { target: { value: TOKEN } })
  fireEvent.click(screen.getByRole('button', { name: 'Connect with Fly.io' }))
  await waitFor(() =>
    expect(vi.mocked(api.setUpAtFly).mock.calls[0][0]).toMatchObject({
      name: 'my-photos',
      existing: true,
    })
  )
})

it('shows the form when the server does not know the image', async () => {
  vi.mocked(api.fetchGalleryHostImage).mockRejectedValue(new Error('Not found'))
  const client = show()
  client.setDefaultOptions({ queries: { retry: false } })
  expect(
    await screen.findByLabelText(/^Token of Fly.io/, undefined, { timeout: 10_000 })
  ).toBeInTheDocument()
}, 15_000)

it('copies the command alone, and selects it without a clipboard', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'))
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  show()
  const command = 'fly tokens create org --org personal --name arciva --expiry 1h'
  fireEvent.click(await screen.findByRole('button', { name: 'Copy command' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Copied' }))
  expect(writeText.mock.calls).toEqual([[command], [command]])
  expect(await screen.findByText(/The command is selected/)).toBeInTheDocument()
  expect(window.getSelection()?.toString()).toBe(command)
  vi.unstubAllGlobals()
})

it('enlarges the storage only after a yes to the price', async () => {
  let finish!: () => void
  vi.mocked(api.enlargeGalleryHost).mockReturnValueOnce(
    new Promise((resolve) => (finish = resolve))
  )
  show(connected)
  fireEvent.click(await screen.findByRole('button', { name: 'Enlarge storage…' }))
  const help = screen.getByText('Does Fly.io demand single sign-on?')
  expect(help.closest('details')).toHaveClass('border')
  expect(help.closest('form')).not.toHaveClass('border')
  const yes = () => screen.getByRole('checkbox', { name: /^I agree that Fly.io charges me/ })
  expect(yes()).toBeRequired()
  expect(yes()).toHaveAccessibleName(/about \$1.50 a month .* about \$0.15/)
  fireEvent.click(yes())
  // Another price needs another yes.
  fireEvent.change(screen.getByLabelText(/^New size/), { target: { value: '20' } })
  expect(yes()).not.toBeChecked()
  expect(yes()).toHaveAccessibleName(/about \$3.00 a month/)
  fireEvent.click(yes())
  fireEvent.change(screen.getByLabelText(/^Token of Fly.io/), { target: { value: TOKEN } })
  fireEvent.click(screen.getByRole('button', { name: 'Enlarge to 20 GB' }))
  await screen.findByRole('button', { name: 'Enlarging…' })
  expect(screen.getByLabelText(/^New size/)).toBeDisabled()
  expect(yes()).toBeDisabled()
  finish()
  expect(await screen.findByText(/The storage was enlarged/)).toBeInTheDocument()
  expect(vi.mocked(api.enlargeGalleryHost).mock.calls[0][0]).toEqual({ token: TOKEN, size_gb: 20 })
})

it('does not offer to cancel a daily limit already sent to the host', async () => {
  let fail!: () => void
  vi.mocked(api.limitGalleryDay).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = () => reject(new Error('Change failed'))
      })
  )
  show(connected)
  const limit = await screen.findByLabelText(/^Limit for one day/)
  fireEvent.change(limit, { target: { value: '10' } })
  fireEvent.click(screen.getByRole('button', { name: 'Change limit' }))
  await screen.findByRole('button', { name: 'Saving…' })
  const cancel = screen.getByRole('button', { name: 'Cancel' })
  expect(cancel).toBeDisabled()
  expect(limit).toBeDisabled()
  fail()
  await screen.findByText('Change failed')
  expect(limit).toBeEnabled()
  expect(limit).toHaveValue(10)
  expect(cancel).toBeEnabled()
})

it('changes the limit of a day, and says what it can cost', async () => {
  vi.mocked(api.limitGalleryDay).mockResolvedValue()
  show(connected)
  const limit = await screen.findByLabelText(/^Limit for one day/)
  expect(limit).toHaveValue(2)
  expect(limit).toHaveAccessibleDescription(/about \$1.20 a month/)
  fireEvent.change(limit, { target: { value: '10' } })
  expect(limit).toHaveAccessibleDescription(/about \$6.00 a month/)
  fireEvent.click(screen.getByRole('button', { name: 'Change limit' }))
  await waitFor(() => expect(api.limitGalleryDay).toHaveBeenCalledWith(10))
})

it('asks for an update of an older gallery host, and offers no storage elsewhere', async () => {
  const nothing = { total_bytes: null, free_bytes: null, day_bytes: null, sent_bytes: null }
  vi.mocked(api.fetchGallerySpace).mockResolvedValue(nothing)
  show(connected)
  expect(await screen.findByText(/too old to say how much fits/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Enlarge storage…' })).not.toBeInTheDocument()
})
