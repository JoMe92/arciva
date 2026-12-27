import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import FreeSpaceDialog from '../FreeSpaceDialog'

const app = window as Window & { Capacitor?: unknown }
let possible: boolean
let deletedToo: boolean | undefined
let unasked: number
let steps: object[]
let calls: [method: string, options: object][]

beforeEach(() => {
  possible = true
  deletedToo = undefined
  unasked = 0
  steps = []
  calls = []
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_plugin: string, method: string, options: { days: number }) => {
      calls.push([method, options])
      if (method === 'free') return steps.shift()
      if (method === 'withDeleted')
        return {
          photos: options.days > 365 ? 200 : 1700,
          bytes: 1024 ** 3,
          deleted: 200,
          inTrash: 7,
          unasked,
        }
      const photos = options.days > 365 ? 0 : options.days ? 1500 : 2000
      return { possible, photos, bytes: 3 * 1024 ** 3, deletedToo }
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
  expect(await screen.findByText(/1,500 photos and videos, 3 GB/)).toBeInTheDocument()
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
  fireEvent.click(screen.getByRole('radio', { name: 'All' }))
  await screen.findByText(/2,000/)
  fireEvent.click(button())
  expect(await screen.findByText('Nothing was deleted.')).toBeInTheDocument()
  expect(calls.at(-1)).not.toBeUndefined()
  expect(calls.filter(([method]) => method === 'free')).toEqual([['free', { days: 0 }]])
})

it('deletes what was deleted in Arciva only if asked, and also alone', async () => {
  deletedToo = true
  steps = [{ deleted: 200, kept: 0, inTrash: 7, more: false }]
  show()
  await screen.findByText(/1,500/)
  const also = screen.getByRole('checkbox', { name: /Also what I deleted in Arciva/ })
  expect(also).not.toBeChecked()
  expect(calls.map(([method]) => method)).not.toContain('withDeleted')
  fireEvent.click(also)
  expect(await screen.findByText(/1,700 photos and videos, 1 GB/)).toBeInTheDocument()
  expect(screen.getByText(/200 of them are deleted in Arciva, and are gone/)).toBeInTheDocument()
  expect(screen.getByText(/7 photos and videos stay, because they are still in/)).toBeVisible()
  fireEvent.click(screen.getByRole('radio', { name: 'None of them' }))
  expect(await screen.findByText(/^200 photos and videos, 1 GB/)).toBeInTheDocument()
  fireEvent.click(button())
  expect(await screen.findByText(/200 photos and videos deleted/)).toBeInTheDocument()
  expect(calls.filter(([method]) => method === 'free')).toEqual([
    ['free', { days: 36500, deleted: true, unasked: 0 }],
  ])
})

it('asks itself about last copies that Android does not ask about', async () => {
  deletedToo = true
  unasked = 3
  steps = [
    { deleted: 150, kept: 0, inTrash: 7, unasked: 2, more: true },
    { deleted: 50, kept: 0, inTrash: 7, unasked: 1, more: false },
  ]
  const free = () => calls.filter(([method]) => method === 'free')
  show()
  fireEvent.click(await screen.findByRole('checkbox', { name: /Also what I deleted/ }))
  await screen.findByText(/200 of them are deleted in Arciva/)
  expect(screen.queryByText(/Android does not ask/)).not.toBeInTheDocument()
  fireEvent.click(button())
  expect(screen.getByRole('alert')).toHaveTextContent('Android does not ask about 3 of them')
  expect(button()).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
  expect(screen.queryByText(/Android does not ask/)).not.toBeInTheDocument()
  expect(free()).toEqual([])

  fireEvent.click(button())
  // Another choice is another question.
  fireEvent.click(screen.getByRole('radio', { name: 'None of them' }))
  expect(await screen.findByText(/^200 photos and videos, 1 GB/)).toBeInTheDocument()
  expect(screen.queryByText(/Android does not ask/)).not.toBeInTheDocument()
  fireEvent.click(button())
  fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }))
  expect(await screen.findByText(/200 photos and videos deleted/)).toBeInTheDocument()
  expect(free()).toEqual([
    ['free', { days: 36500, deleted: true, unasked: 3 }],
    ['free', { days: 36500, deleted: true, unasked: 1 }],
  ])
})

it('offers nothing of it with an app from before', async () => {
  show()
  await screen.findByText(/1,500/)
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('radio', { name: 'None of them' })).not.toBeInTheDocument()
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
