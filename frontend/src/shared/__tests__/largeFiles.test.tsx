import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { addPicture } from '../api/agent'
import { restoreBackup } from '../api/backups'
import { exportAsImages, fetchExportedFile } from '../api/exports'
import { importLookupTable } from '../api/lookupTables'
import { sendCatalog } from '../api/moves'
import { sendSound } from '../api/sounds'
import VideoPlayer from '../components/VideoPlayer'
import { startDownloads, triggerBrowserDownload } from '../downloads'
import { noteMobileData, resetMobileData } from '../mobileData'
import type { MobileDataStatus } from '../offline'
import MobileDataQuestion from '../../features/phone/MobileDataQuestion'
import DownloadNotice from '../../features/phone/DownloadNotice'

const metered: MobileDataStatus = {
  network: 'metered',
  saver: false,
  choice: 'lists',
  limitBytes: 0,
  state: 'saving',
  reason: 'metered',
  used: { total: 0, pictures: 0, uploads: 0 },
  allowed: null,
}
const app = window as Window & { Capacitor?: unknown }
const file = new File(['12345'], 'a.bin')
let reason: string
let calls: [method: string, options: Record<string, unknown>][]
let sent: string[]
let clicked: string[]
let filenames: string[]
let fail: string | null
const permits = () => calls.filter(([method]) => method === 'permit').map(([, options]) => options)

beforeEach(() => {
  reason = 'metered'
  calls = []
  sent = []
  clicked = []
  filenames = []
  fail = null
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_: string, method: string, options: Record<string, unknown>) => {
      calls.push([method, options])
      if (method === fail) throw new Error('internal detail')
      if (method === 'status') return { data: metered }
      return method === 'may' ? { allowed: false, reason } : { id: '1' }
    },
  }
  vi.stubGlobal('fetch', async (url: string, init?: { headers?: Record<string, string> }) => {
    if (init?.headers?.Range)
      return new Response('1', { status: 206, headers: { 'Content-Range': 'bytes 0-0/7000000' } })
    sent.push(url)
    return Response.json({})
  })
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      upload = {}
      status = 200
      responseText = '{}'
      onload = () => {}
      open(_: string, url: string) {
        sent.push(url)
      }
      setRequestHeader() {}
      send() {
        this.onload()
      }
    }
  )
  // jsdom cannot download.
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    clicked.push(this.getAttribute('href')!)
    filenames.push(this.download)
  })
  noteMobileData(metered)
})
afterEach(() => {
  delete app.Capacitor
  resetMobileData()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const answer = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))

const stop = new AbortController().signal
it.each<[string, () => Promise<unknown>]>([
  ['/v1/projects/backups', () => restoreBackup(file, { signal: stop, onProgress: () => {} })],
  ['/v1/moves/catalogs', () => sendCatalog(file, () => {})],
  ['/v1/sounds', () => sendSound(file, () => {})],
  ['/v1/lookup-tables', () => importLookupTable(file, 'a')],
  ['/v1/agent/pictures', () => addPicture(file)],
  [
    '/v1/export-jobs/1/download',
    () => fetchExportedFile({ url: '/v1/export-jobs/1/download', filename: 'a' }),
  ],
])('asks before %s', async (path, action) => {
  render(<MobileDataQuestion />)
  const refused = action().catch((error: Error) => error.message)
  await answer('Cancel')
  expect(await refused).toMatch(/Nothing was sent or loaded/)
  expect(sent).toEqual([])

  const allowed = action()
  await answer('Use mobile data')
  await allowed
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain(path)
  expect(permits()).toEqual([{ paths: [path], once: false }])
  expect(calls.at(-1)).toEqual(['release', { id: '1' }])
})

it('asks once for an export of many photos, and knows how much that is', async () => {
  render(<MobileDataQuestion />)
  const loaded: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const id = url.endsWith(':cancel') ? '' : JSON.parse(String(init.body)).photo_ids[0]
      return Response.json({
        id,
        status: 'completed',
        download_url: `/v1/export-jobs/${id}/download`,
      })
    }
    if (new Headers(init?.headers).has('Range'))
      return new Response('1', { status: 206, headers: { 'Content-Range': 'bytes 0-0/2000000' } })
    loaded.push(url)
    return new Response('x')
  })
  const begin = (signal?: AbortSignal) =>
    exportAsImages(
      { photoIds: ['a', 'b', 'c'], namePattern: '', watermark: { text: '' } } as never,
      {
        signal,
      }
    )
  const images = begin()
  await screen.findByText(/about 5.72 MB/)
  expect(loaded).toEqual([])
  await answer('Use mobile data')
  expect(await images).toHaveLength(3)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(permits()).toEqual([
    { paths: ['a', 'b', 'c'].map((id) => `/v1/export-jobs/${id}/download`), once: false },
  ])

  // Who cancels the export has answered the question as well.
  const stop = new AbortController()
  const cancelled = begin(stop.signal).catch((error: Error) => error.name)
  await screen.findByRole('dialog')
  act(() => stop.abort())
  expect(await cancelled).toBe('AbortError')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(loaded).toHaveLength(3)
})

function Downloads() {
  return (
    <>
      <DownloadNotice />
      <MobileDataQuestion />
    </>
  )
}

it('asks again if the phone could not grant permission for the download', async () => {
  fail = 'permit'
  render(<Downloads />)
  triggerBrowserDownload('/v1/a.zip', 'photos.zip')
  await answer('Use mobile data')
  const failure = await screen.findByRole('alert')
  expect(clicked).toEqual([])
  expect(failure).toHaveTextContent('Could not start the download')
  expect(failure).not.toHaveTextContent('internal detail')
  fail = null
  await answer('Try again')
  expect(await screen.findByRole('dialog')).toHaveTextContent('6.68 MB')
  expect(clicked).toEqual([])
  await answer('Use mobile data')
  expect(await screen.findByRole('status')).toHaveTextContent('The download has started.')
  expect(clicked).toEqual(['/v1/a.zip'])
  expect(filenames).toEqual(['photos.zip'])
  expect(permits()).toHaveLength(2)

  act(() => triggerBrowserDownload('/v1/b.zip'))
  await answer('Cancel')
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(clicked).toEqual(['/v1/a.zip'])
})

it('gives back an unused permission when the download cannot start', async () => {
  vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => {
    throw new Error('internal detail')
  })
  render(<Downloads />)
  triggerBrowserDownload('/v1/a.zip')
  await answer('Use mobile data')
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start the download')
  expect(screen.queryByRole('status')).toBeNull()
  expect(document.querySelector('a[data-asked]')).toBeNull()
  expect(calls.at(-1)).toEqual(['release', { id: '1' }])
})

it('checks the network again when retrying a download held back by the app', async () => {
  startDownloads()
  noteMobileData({ ...metered, network: 'free', state: 'full', reason: null })
  fail = 'status'
  render(<Downloads />)
  const event = Object.assign(new Event('arciva:download'), { url: '/v1/a.zip', bytes: 7000000 })
  await act(async () => {
    window.dispatchEvent(event)
  })
  expect(screen.getByRole('alert')).toHaveTextContent('Could not start the download')
  expect(clicked).toEqual([])
  fail = null
  await answer('Try again')
  expect(await screen.findByRole('dialog')).toHaveTextContent('6.68 MB')
  expect(calls.filter(([method]) => method === 'status')).toHaveLength(2)
  await answer('Cancel')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
  expect(permits()).toEqual([])
  expect(clicked).toEqual([])
})

it('asks before each download, also for a plain link, and once for each file', async () => {
  startDownloads()
  render(
    <>
      <MobileDataQuestion />
      <a href="/v1/image-hub/originals.zip" download>
        All
      </a>
    </>
  )
  // A real click, which the browser would follow.
  const link = screen.getByText('All')
  expect(fireEvent(link, new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(false)
  expect(await screen.findByRole('dialog')).toHaveTextContent('6.68 MB')
  await answer('Use mobile data')
  await waitFor(() => expect(clicked).toHaveLength(1))
  expect(permits()).toEqual([{ paths: ['/v1/image-hub/originals.zip'], once: true }])

  triggerBrowserDownload('/v1/export-jobs/1/download')
  triggerBrowserDownload('/v1/export-jobs/2/download')
  await answer('Use mobile data')
  await waitFor(() => expect(clicked).toHaveLength(2))
  await answer('Use mobile data')
  await waitFor(() => expect(clicked).toHaveLength(3))

  // What the app has held back.
  const event = Object.assign(new Event('arciva:download'), { url: '/v1/a.zip', bytes: 5 })
  act(() => void window.dispatchEvent(event))
  await answer('Cancel')
  expect(clicked).toHaveLength(3)
})

it('asks about a download that the app holds back, also if the page still believes in Wi-Fi', async () => {
  startDownloads()
  noteMobileData({ ...metered, network: 'free', state: 'full', reason: null })
  render(<MobileDataQuestion />)
  const event = Object.assign(new Event('arciva:download'), { url: '/v1/a.zip', bytes: 5 })
  act(() => void window.dispatchEvent(event))
  await screen.findByRole('dialog', { name: 'Use mobile data?' })
  expect(clicked).toEqual([])
  await answer('Use mobile data')
  await waitFor(() => expect(clicked).toEqual(['/v1/a.zip']))
})

it('explains a choice for no mobile data, and offers no way that fails', async () => {
  reason = 'choice'
  render(<MobileDataQuestion />)
  triggerBrowserDownload('/v1/export-jobs/1/download')
  expect(await screen.findByRole('dialog', { name: 'No mobile data' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Use mobile data' })).toBeNull()
  await answer('Close')
  expect(clicked).toEqual([])
})

it('lies above the dialog that has asked', async () => {
  const Settings = () =>
    createPortal(
      <div role="dialog" aria-label="Settings">
        <button onClick={() => triggerBrowserDownload('/v1/a.zip')}>All</button>
      </div>,
      document.body
    )
  render(
    <>
      <MobileDataQuestion />
      <Settings />
    </>
  )
  fireEvent.click(screen.getByText('All'))
  const question = await screen.findByRole('dialog', { name: 'Use mobile data?' })
  const settings = screen.getByRole('dialog', { name: 'Settings' })
  expect(settings.compareDocumentPosition(question)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})

it('holds a film again that was begun on Wi-Fi, instead of calling it unreadable', async () => {
  noteMobileData({ ...metered, network: 'free', state: 'full', reason: null })
  render(<VideoPlayer assetId="1" name="film.mp4" />)
  const film = screen.getByLabelText('film.mp4')
  act(() => noteMobileData(metered))
  fireEvent.error(film)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: 'Load the video' })).toBeInTheDocument()
})
