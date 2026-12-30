import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GridView } from '../../features/workspace/components/Views'
import type { Photo } from '../../features/workspace/types'
import AssetTile from '../../features/hub/components/AssetTile'
import { useProjectPlace } from '../../features/projects/useProjectPlace'
import OfflineNotice from '../../components/OfflineNotice'
import { usePhotoPlace } from '../photoPlaces'

vi.mock('../api/auth', () => ({ me: vi.fn(async () => ({ id: 'me' })) }))

const HERE = '/v1/assets/a/preview?v=1'
const AWAY = '/v1/assets/b/preview?v=1'
let here: string[]
let projects: object[]
const nativePromise = vi.fn(async (_: string, method: string, options?: { paths?: string[] }) => {
  if (method === 'has') return { here: options!.paths!.filter((path) => here.includes(path)) }
  return { connected: false, projects }
})

const connection = (connected: boolean) =>
  act(async () => {
    window.dispatchEvent(Object.assign(new Event('arciva:connection'), { connected }))
    await vi.advanceTimersByTimeAsync(100)
  })
const questions = () => nativePromise.mock.calls.filter(([, method]) => method === 'has')

beforeEach(() => {
  vi.useFakeTimers()
  here = [HERE]
  projects = []
  nativePromise.mockClear()
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
})
afterEach(async () => {
  await connection(true)
  vi.useRealTimers()
  delete (window as Window & { Capacitor?: unknown }).Capacitor
})

function Place({ file }: { file: string | null | undefined }) {
  return <p>{usePhotoPlace(file) ?? 'none'}</p>
}
const places = (container: HTMLElement) =>
  [...container.querySelectorAll('p')].map((node) => node.textContent)

it('asks the app once for all tiles, and only without a connection', async () => {
  const { container } = render(
    <>
      <Place file={`http://pi.local:8000${HERE}`} />
      <Place file={AWAY} />
      <Place file={null} />
      <Place file={undefined} />
    </>
  )
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(places(container)).toEqual(['none', 'none', 'none', 'none'])
  expect(questions()).toHaveLength(0)

  await connection(false)
  expect(places(container)).toEqual(['phone', 'server', 'server', 'none'])
  expect(questions()).toHaveLength(1)

  // With a connection, the other photo comes onto the phone as well.
  await connection(true)
  expect(places(container)).toEqual(['none', 'none', 'none', 'none'])
  here = [HERE, AWAY]
  await connection(false)
  expect(places(container)).toEqual(['phone', 'phone', 'server', 'none'])
})

it('marks nothing in a browser, or if the app does not know the question', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  nativePromise.mockRejectedValueOnce(new Error('"ArcivaOffline.has()" is not implemented'))
  const { container } = render(<Place file={HERE} />)
  await connection(false)
  expect(places(container)).toEqual(['none'])
  expect(logged).toHaveBeenCalledOnce()
  logged.mockRestore()
  await connection(true)
  delete (window as Window & { Capacitor?: unknown }).Capacitor
  await connection(false)
  expect(places(container)).toEqual(['none'])
})

it('explains the cloud as soon as there is one', async () => {
  const client = new QueryClient()
  const page = (file: string) => (
    <QueryClientProvider client={client}>
      <OfflineNotice />
      <Place file={file} />
    </QueryClientProvider>
  )
  const { rerender } = render(page(HERE))
  await connection(false)
  expect(screen.getByRole('status')).not.toHaveTextContent('Opens only with the server')
  rerender(page(AWAY))
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(screen.getByRole('status')).toHaveTextContent('Opens only with the server')
})

it('gives a project the phone only if all of its photos are there', async () => {
  const list = (id: string) => `/v1/projects/${id}/assets?sort=newest&limit=200`
  const Project = ({ id }: { id: string }) => <p>{useProjectPlace(id, id === 'own') ?? 'none'}</p>
  here = ['all', 'some', 'seen'].map(list)
  projects = [
    { id: 'all', pictures: 4, here: 4, running: false },
    { id: 'some', pictures: 4, here: 3, running: false },
  ]
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      {['all', 'some', 'seen', 'never', 'own'].map((id) => (
        <Project key={id} id={id} />
      ))}
    </QueryClientProvider>
  )
  await connection(false)
  expect(places(container)).toEqual(['phone', 'none', 'none', 'server', 'none'])
})

const photo = (id: string, extra: Partial<Photo>) =>
  ({
    id,
    name: id,
    type: 'JPEG',
    status: 'READY',
    rating: 0,
    tag: 'None',
    metadataWarnings: [],
    ...extra,
  }) as Photo

it.each([true, false])('marks the photos of a project (compact: %s)', async (compact) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800)
  render(
    <div className="overflow-auto">
      <GridView
        items={[
          photo('here', { previewSrc: HERE }),
          photo('away', { previewSrc: AWAY }),
          photo('film', { type: 'VIDEO', previewSrc: HERE }),
        ]}
        size={120}
        compact={compact}
        onOpen={() => {}}
      />
    </div>
  )
  await connection(false)
  const name = (id: string) => screen.getByRole('button', { name: new RegExp(`Open ${id}`) })
  expect(name('here')).toHaveAccessibleName('Open here, opens without a connection')
  expect(name('away')).toHaveAccessibleName('Open away, opens only with the server')
  expect(name('film')).toHaveAccessibleName('Open film, opens only with the server')
  expect(document.querySelectorAll('[data-place]')).toHaveLength(3)
  vi.restoreAllMocks()
})

it('shows one phone on a photo that came from the phone', () => {
  const tile = {
    id: 'a',
    assetIds: ['a'],
    isPaired: false,
    primary: { asset_id: 'a', original_filename: 'a.jpg', type: 'JPEG', source: 'phone' },
  } as unknown as React.ComponentProps<typeof AssetTile>['tile']
  const { rerender } = render(<AssetTile tile={tile} viewMode="grid" onClick={() => {}} />)
  expect(screen.getByTitle('From the phone')).toBeInTheDocument()
  rerender(<AssetTile tile={tile} viewMode="grid" place="phone" onClick={() => {}} />)
  expect(screen.queryByTitle('From the phone')).toBeNull()
  expect(screen.getByTitle('opens without a connection')).toBeInTheDocument()
})

it('never says that a photo of this phone needs the server', async () => {
  const own = {
    id: 'a',
    name: 'own.dng',
    type: 'RAW',
    onPhone: true,
    thumbSrc: '/_phone/library/a?size=256',
    previewSrc: '/_phone/library/a?size=2048',
  } as unknown as Photo
  const film = { ...own, id: 'b', name: 'own.mp4', type: 'VIDEO' } as Photo
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <GridView items={[own, film]} size={120} compact onOpen={() => {}} />
      <Place file={own.previewSrc} />
    </QueryClientProvider>
  )
  await connection(false)
  const names = [...container.querySelectorAll('button[aria-label]')].map((tile) =>
    tile.getAttribute('aria-label')
  )
  expect(names).toEqual(['Open own.dng, only on this phone', 'Open own.mp4, only on this phone'])
  expect(places(container)).toEqual(['phone'])
  expect(questions()).toHaveLength(0)
})
