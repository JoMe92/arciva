import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MobileDataStatus } from '../../../shared/offline'

const { callNative } = vi.hoisted(() => ({ callNative: vi.fn() }))
vi.mock('../../../shared/native', async (original) => ({
  ...(await original<typeof import('../../../shared/native')>()),
  callNative,
}))
import { noteMobileData, resetMobileData } from '../../../shared/mobileData'
import MobileDataCard from '../MobileDataCard'

const MB = 1024 * 1024
const data: MobileDataStatus = {
  network: 'metered',
  saver: false,
  choice: 'pictures',
  limitBytes: 500 * MB,
  state: 'full',
  reason: null,
  used: { total: 0, pictures: 0, uploads: 0 },
  allowed: null,
}

beforeEach(() => {
  callNative.mockReset()
  callNative.mockImplementation(async (_plugin, _method, { limitBytes = data.limitBytes }) => ({
    connected: true,
    projects: [],
    data: { ...data, limitBytes },
  }))
  noteMobileData(data)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MobileDataCard />
    </QueryClientProvider>
  )
})
afterEach(resetMobileData)

const field = () => screen.getByLabelText('Megabytes a month')
const type = (value: string) => {
  fireEvent.change(field(), { target: { value } })
  fireEvent.blur(field())
}

it.each([
  ['1', 1],
  ['0.2', 1],
  ['1500', 1500],
  ['5000', 5000],
  ['99999999999', MB],
])('keeps %s megabytes as an amount', async (typed, megabytes) => {
  type(typed)
  const options = { choice: 'pictures', limitBytes: megabytes * MB }
  await waitFor(() => expect(callNative).toHaveBeenCalledWith('ArcivaOffline', 'setData', options))
  await waitFor(() => expect(field()).toHaveValue(megabytes))
})

it.each(['', '0', '-5'])('goes back to the amount of before after "%s"', (typed) => {
  type(typed)
  expect(callNative).not.toHaveBeenCalledWith('ArcivaOffline', 'setData', expect.anything())
  expect(field()).toHaveValue(500)
})

it('counts on while it is open', async () => {
  const used = { total: 3 * MB, pictures: 3 * MB, uploads: 0 }
  callNative.mockResolvedValue({ connected: true, projects: [], data: { ...data, used } })
  expect(screen.getByText(/^Used this month: 0/)).toBeInTheDocument()
  expect(await screen.findByText(/^Used this month: 3/, {}, { timeout: 6_000 })).toBeInTheDocument()
  // Asking alone changes nothing.
  expect(callNative.mock.calls.every(([, method]) => method === 'status')).toBe(true)
}, 8_000)
