import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import FreeSpaceDialog from '../FreeSpaceDialog'

const app = window as Window & { Capacitor?: unknown }
let possible: boolean
let steps: object[]
let calls: [method: string, options: object][]

beforeEach(() => {
  possible = true
  steps = []
  calls = []
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_plugin: string, method: string, options: { days: number }) => {
      calls.push([method, options])
      if (method === 'free') return steps.shift()
      return { possible, photos: options.days ? 1500 : 2000, bytes: 3 * 1024 ** 3 }
    },
  }
})
afterEach(() => {
  delete app.Capacitor
  vi.unstubAllGlobals()
})

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FreeSpaceDialog onClose={vi.fn()} />
    </QueryClientProvider>
  )
const button = () => screen.getByRole('button', { name: 'Delete from this phone' })

it('deletes as many as it says, in steps', async () => {
  steps = [
    { deleted: 1000, kept: 0, more: true },
    { deleted: 498, kept: 2, more: false },
  ]
  show()
  expect(await screen.findByText(/1,500 photos and videos, 3.00 GB/)).toBeInTheDocument()
  fireEvent.click(button())
  expect(await screen.findByText(/1,498 photos and videos deleted/)).toBeInTheDocument()
  expect(screen.getByText(/2 photos and videos stay/)).toBeInTheDocument()
  expect(calls.filter(([method]) => method === 'free')).toEqual([
    ['free', { days: 30 }],
    ['free', { days: 30 }],
  ])
})

it('asks no more after the user has refused', async () => {
  steps = [{ deleted: 0, kept: 0, more: true, cancelled: true }]
  show()
  await screen.findByText(/1,500/)
  fireEvent.change(screen.getByLabelText('Photos'), { target: { value: '0' } })
  await screen.findByText(/2,000/)
  fireEvent.click(button())
  expect(await screen.findByText('Nothing was deleted.')).toBeInTheDocument()
  expect(calls.at(-1)).not.toBeUndefined()
  expect(calls.filter(([method]) => method === 'free')).toEqual([['free', { days: 0 }]])
})

it('says on an iPhone what stays, and what iCloud does', async () => {
  show()
  await screen.findByText(/1,500/)
  expect(screen.queryByText(/iCloud/)).not.toBeInTheDocument()
  cleanup()
  vi.stubGlobal('location', { ...window.location, protocol: 'arciva:' })
  show()
  const text = await screen.findByText(/Live Photos, bursts and photos that you edited/)
  expect(text).toHaveTextContent('also disappear from your other devices')
})

it('says that the phone is too old', async () => {
  possible = false
  show()
  expect(await screen.findByText(/Android 11/)).toBeInTheDocument()
  await waitFor(() => expect(button()).toBeDisabled())
})
