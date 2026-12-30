import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as auth from '../../shared/api/auth'
import { noteMobileData, resetMobileData, startMobileData } from '../../shared/mobileData'
import { editImages, keepFor, picturesOf, type MobileDataStatus } from '../../shared/offline'
import * as outbox from '../../shared/saving/outbox'
import type { AssetListItem } from '../../shared/api/assets'
import { profilePreviewPath } from '../../shared/api/profiles'
import { developmentOf, quickFixStateFromApi } from '../../features/workspace/quickFixState'
import { forgetGaps, noteGap } from '../../shared/serverGaps'
import OfflineNotice from '../OfflineNotice'

vi.mock('../../shared/api/auth', () => ({ me: vi.fn(async () => ({ id: 'me' })) }))

const connection = (connected: boolean) =>
  act(() => void window.dispatchEvent(Object.assign(new Event('arciva:connection'), { connected })))

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  connection(true)
  forgetGaps()
  resetMobileData()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (window as Window & { Capacitor?: unknown }).Capacitor
})

const show = (client: QueryClient) =>
  render(
    <QueryClientProvider client={client}>
      <OfflineNotice />
    </QueryClientProvider>
  )

it('says that photos come from the phone, and loads everything again afterwards', async () => {
  const client = new QueryClient()
  client.setQueryData(['projects'], [])
  const isOld = () => client.getQueryState(['projects'])!.isInvalidated
  show(client)
  expect(screen.queryByRole('status')).toBeNull()
  connection(false)
  expect(screen.getByRole('status')).toHaveTextContent(
    'No connection. You see what is on this phone.'
  )
  await act(() => vi.advanceTimersByTimeAsync(31_000))
  expect(auth.me).toHaveBeenCalledTimes(2)
  expect(isOld()).toBe(false)

  let sent = (_: boolean) => {}
  vi.spyOn(outbox, 'sendNow').mockReturnValue(new Promise((resolve) => (sent = resolve)))
  connection(true)
  expect(screen.queryByRole('status')).toBeNull()
  await act(() => vi.advanceTimersByTimeAsync(1_000))
  // An answer from before the edits would bring back what they have changed.
  expect(isOld()).toBe(false)
  await act(async () => sent(true))
  expect(isOld()).toBe(true)
})

it('loads nothing again if the app only repeats that the connection is there', async () => {
  const client = new QueryClient()
  client.setQueryData(['projects'], [])
  show(client)
  const send = vi.spyOn(outbox, 'sendNow')
  connection(true)
  connection(true)
  await act(() => vi.advanceTimersByTimeAsync(1_000))
  expect(send).not.toHaveBeenCalled()
  expect(client.getQueryState(['projects'])!.isInvalidated).toBe(false)
})

/** The app answers what the connection is like once the test says so. */
function appWith(status: object) {
  let answer = () => {}
  const nativePromise = vi.fn(() => new Promise((resolve) => (answer = () => resolve(status))))
  const Capacitor = {
    isNativePlatform: () => true,
    PluginHeaders: [{ name: 'ArcivaOffline' }],
    isPluginAvailable: () => true,
    nativePromise,
  }
  Object.assign(window, { Capacitor })
  return () => act(async () => answer())
}

it('asks the app at the start, as the connection may be gone before the page listens', async () => {
  const answer = appWith({ connected: false, projects: [] })
  const client = new QueryClient()
  client.setQueryData(['imagehub-assets'], [])
  show(client)
  startMobileData()
  expect(screen.queryByRole('status')).toBeNull()
  await answer()
  expect(screen.getByRole('status')).toHaveTextContent('No connection.')
  // Also what was loaded before the answer came from the phone.
  connection(true)
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(client.getQueryState(['imagehub-assets'])!.isInvalidated).toBe(true)
})

it('believes what the app has said while the question was on its way', async () => {
  const answer = appWith({ connected: false, projects: [] })
  show(new QueryClient())
  startMobileData()
  connection(true)
  await answer()
  expect(screen.queryByRole('status')).toBeNull()
})

it('does not speak of a missing connection if the user has turned mobile data off', () => {
  show(new QueryClient())
  act(() => noteMobileData({ state: 'none', reason: 'choice' } as MobileDataStatus))
  connection(false)
  expect(screen.getByRole('status')).toHaveTextContent('Mobile data is off for Arciva.')
})

it('loads the long lists of the library again only if they come from the phone', async () => {
  const client = new QueryClient()
  const server = ['imagehub-assets', 'server']
  const phone = ['imagehub-assets', 'phone']
  client.setQueryData(server, [])
  show(client)
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  connection(false)
  await act(() => vi.advanceTimersByTimeAsync(1_000))
  client.setQueryData(phone, [])
  connection(true)
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(client.getQueryState(server)!.isInvalidated).toBe(false)
  expect(client.getQueryState(phone)!.isInvalidated).toBe(true)
})

it('has the login kept once the app knows whose it is', async () => {
  vi.mocked(auth.me).mockClear()
  await keepFor('me')
  // A browser keeps nothing.
  expect(auth.me).not.toHaveBeenCalled()

  let known = () => {}
  const nativePromise = vi.fn(() => new Promise<void>((resolve) => (known = resolve)))
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
  const kept = keepFor('me')
  expect(nativePromise).toHaveBeenCalledWith('ArcivaOffline', 'use', { account: 'me' })
  expect(auth.me).not.toHaveBeenCalled()
  known()
  await kept
  expect(auth.me).toHaveBeenCalledOnce()
})

it('keeps all pictures that the edits need', () => {
  const edits = {
    quick_fix: {
      layers: [{ mask: [{ image: 'm1' }, { radius: 3 }] }],
      retouch: [{ image: 'r1' }, { image: 'm1' }],
    },
  }
  expect([...editImages(edits)]).toEqual(['m1', 'r1'])
  const item = {
    id: 'a',
    thumb_url: '/t',
    grid_url: null,
    preview_url: '/p',
    metadata_state: { edits },
  } as unknown as AssetListItem
  expect(picturesOf([item])).toEqual([
    '/t',
    '/p',
    // As the editor asks for them.
    '/v1/assets/a/edit-images/m1?v=m1',
    '/v1/assets/a/edit-images/r1?v=r1',
  ])
})

const plain = '/v1/assets/a/preview?v=1'
const edited = (original_filename: string, quick_fix: object) =>
  ({
    id: 'a',
    original_filename,
    preview_url: plain,
    metadata_state: { edits: { quick_fix } },
  }) as unknown as AssetListItem

it('keeps a RAW photo with the camera profile that was chosen for it', () => {
  const photo = (name: string, profile: string | null) => edited(name, { profile })
  expect(picturesOf([photo('a.RAF', 'provia')])).toEqual([
    plain,
    '/v1/assets/a/developed/provia/preview?v=1',
  ])
  expect(picturesOf([photo('a.RAF', null)])).toEqual([plain])
  expect(picturesOf([photo('a.jpg', 'provia')])).toEqual([plain])
})

it('keeps own profiles, calibrations and lookup tables as the editor asks for them', () => {
  const look = { curve: [0, 1] }
  const calibration = { name: "Anna's light", lights: [{ kelvin: 5000, matrix: [1, 0, 0] }] }
  for (const edits of [
    { profile: 'provia', calibration, neutral: [1, 0.9, 0.8] },
    { ownProfile: { name: 'Portra', look }, calibration },
    { neutral: [1, 0.9, 0.8] },
  ]) {
    const asked = profilePreviewPath(plain, developmentOf(quickFixStateFromApi(edits)))!
    expect(asked).not.toContain("'")
    expect(picturesOf([edited('a.RAF', edits)])).toEqual([plain, asked])
  }
  const table = { lut: { externalId: '0a1b', name: 'Print', intensity: 1 } }
  // The table is there once, however many photos have it.
  expect(picturesOf([edited('a.jpg', table), edited('b.jpg', table)])).toEqual([
    plain,
    '/v1/lookup-tables/content/0a1b',
  ])
})

it('says that something of the server is missing, until the list was answered', () => {
  show(new QueryClient())
  act(() => noteGap('library', true))
  expect(screen.queryByRole('status')).toBeNull()
  connection(false)
  const text = 'Photos and projects of your server are missing until it can be reached.'
  expect(screen.getByRole('status')).toHaveTextContent(text)
  act(() => noteGap('library', false))
  expect(screen.getByRole('status')).not.toHaveTextContent(text)
})
