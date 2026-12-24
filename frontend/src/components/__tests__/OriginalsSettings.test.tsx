import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fetchOriginalsPlace, type OriginalsPlace } from '../../shared/api/processing'
import OriginalsSettings from '../OriginalsSettings'

vi.mock('../../shared/api/processing', () => ({ fetchOriginalsPlace: vi.fn() }))

const NAS: OriginalsPlace = {
  chosen: true,
  state: 'connected',
  folder: '/mnt/nas/photos',
  free_bytes: 12 * 1024 ** 4,
  total_bytes: 20 * 1024 ** 4,
}

const show = (place: OriginalsPlace) => {
  vi.mocked(fetchOriginalsPlace).mockResolvedValue(place)
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <OriginalsSettings />
    </QueryClientProvider>
  )
}

beforeEach(() => vi.mocked(fetchOriginalsPlace).mockReset())

it('shows the folder and the free space', async () => {
  show(NAS)
  expect(await screen.findByText('/mnt/nas/photos')).toBeTruthy()
  expect(screen.getByText(/are free/)).toBeTruthy()
})

it('says what works while the drive is gone', async () => {
  show({ ...NAS, state: 'not_connected', free_bytes: null, total_bytes: null })
  expect((await screen.findByRole('status')).textContent).toContain('imports wait')
})

it('shows nothing for the usual folder', async () => {
  const { container } = show({ ...NAS, chosen: false, folder: null })
  await waitFor(() => expect(fetchOriginalsPlace).toHaveBeenCalled())
  expect(container.innerHTML).toBe('')
})
