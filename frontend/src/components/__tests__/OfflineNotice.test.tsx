import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as auth from '../../shared/api/auth'
import { editImages, picturesOf } from '../../shared/offline'
import type { AssetListItem } from '../../shared/api/assets'
import OfflineNotice from '../OfflineNotice'

vi.mock('../../shared/api/auth', () => ({ me: vi.fn(async () => ({ id: 'me' })) }))

const connection = (connected: boolean) =>
  act(() => void window.dispatchEvent(Object.assign(new Event('arciva:connection'), { connected })))

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  connection(true)
  vi.useRealTimers()
})

it('says that photos come from the phone, and loads everything again afterwards', async () => {
  const client = new QueryClient()
  const load = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <OfflineNotice />
    </QueryClientProvider>
  )
  expect(screen.queryByRole('status')).toBeNull()
  connection(false)
  expect(screen.getByRole('status')).toHaveTextContent(
    'No connection. You see what is on this phone.'
  )
  await act(() => vi.advanceTimersByTimeAsync(31_000))
  expect(auth.me).toHaveBeenCalledTimes(2)
  expect(load).not.toHaveBeenCalledWith()
  connection(true)
  expect(screen.queryByRole('status')).toBeNull()
  expect(load).toHaveBeenCalledWith()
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
    '/v1/assets/a/edit-images/m1',
    '/v1/assets/a/edit-images/r1',
  ])
})
