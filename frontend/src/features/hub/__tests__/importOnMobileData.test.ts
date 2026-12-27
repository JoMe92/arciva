import { QueryClient } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  answerQuestion,
  noteMobileData,
  resetMobileData,
  tellChange,
  useDataQuestion,
} from '../../../shared/mobileData'
import type { MobileDataStatus } from '../../../shared/offline'
import { putUpload, receivedBytes } from '../../../shared/api/uploads'
import { DataGate } from '../dataGate'
import {
  forgetImport,
  importPhotos,
  resumeImport,
  retryImport,
  startImport,
  startMove,
  useImport,
} from '../importPhotos'

vi.mock('../../../shared/api/processing', () => ({ fetchProcessingState: vi.fn(async () => ({})) }))
vi.mock('../../../shared/api/moves', () => ({ describeUpload: vi.fn() }))
vi.mock('../../../shared/api/uploads', () => {
  const begun = () => ({ assetId: 'a', uploadToken: 't', maxBytes: 1, known: false })
  return {
    beginUploads: vi.fn(async (files: unknown[]) => files.map(() => ({ upload: begun() }))),
    initUpload: vi.fn(async () => begun()),
    initDirectUpload: vi.fn(async () => begun()),
    completeUpload: vi.fn(async () => ({ status: 'READY' })),
    receivedBytes: vi.fn(async () => 2),
    putUpload: vi.fn(),
  }
})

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
const free: MobileDataStatus = { ...metered, network: 'free', state: 'full', reason: null }
const app = window as Window & { Capacitor?: unknown }
const client = new QueryClient()
const photo = () => new File(['12345'], 'a.jpg')
const put = vi.mocked(putUpload)
let reason: string
let calls: string[]

/** Like a real request: it ends when it is aborted. */
const hang = (...[, , , , , , signal]: Parameters<typeof putUpload>) =>
  new Promise<never>((_, reject) =>
    signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))
  )

beforeEach(() => {
  reason = 'metered'
  calls = []
  put.mockReset().mockResolvedValue({ ok: true, bytes: 5, status: 'READY' })
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_: string, method: string) => {
      calls.push(method)
      return method === 'may' ? { allowed: false, reason } : { id: '1' }
    },
  }
})
afterEach(() => {
  act(forgetImport)
  resetMobileData()
  delete app.Capacitor
})
const shown = () => renderHook(() => ({ state: useImport(), question: useDataQuestion() })).result

it('stops when Wi-Fi ends, says why, and goes on with Wi-Fi without a loss', async () => {
  const result = shown()
  noteMobileData(free)
  put.mockImplementation(hang)
  act(() => startImport([photo(), photo()], client))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))

  act(() => noteMobileData(metered))
  await waitFor(() =>
    expect(result.current.state).toMatchObject({
      running: true,
      halt: { by: 'data', data: 'metered' },
      done: 0,
      failed: [],
      bytesLeft: 10,
    })
  )
  expect(put.mock.calls.every((call) => call[6]?.aborted)).toBe(true)
  expect(result.current.question).toBeNull()

  put.mockClear().mockResolvedValue({ ok: true, bytes: 5, status: 'READY' })
  act(() => noteMobileData(free))
  await waitFor(() => expect(result.current.state).toMatchObject({ running: false, done: 2 }))
  // Only what the server did not have yet.
  expect(receivedBytes).toHaveBeenCalled()
  expect(put.mock.calls.map((call) => call[4])).toEqual([2, 2])
})

it('goes on with mobile data after a yes, and stops when the month is used up', async () => {
  const result = shown()
  noteMobileData(free)
  put.mockImplementation(hang)
  act(() => startImport([photo()], client))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  act(() => noteMobileData(metered))
  await waitFor(() => expect(result.current.state?.halt?.by).toBe('data'))

  act(resumeImport)
  await waitFor(() => expect(result.current.question).toMatchObject({ bytes: 5 }))
  act(() => answerQuestion(true))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(calls).toContain('permit')
  expect(result.current.state?.halt).toBeNull()

  reason = 'month'
  act(() => noteMobileData({ ...metered, reason: 'month' }))
  await waitFor(() => expect(result.current.state?.halt?.data).toBe('month'))
  act(forgetImport)
  expect(calls).toContain('release')
})

it.each<[string, () => void]>([
  ['an import', () => startImport([photo()], client)],
  ['a move', () => startMove([{ file: photo(), about: async () => ({ app: 'x' }) }], client)],
])('asks before %s', async (_, start) => {
  const result = shown()
  noteMobileData(metered)
  act(start)
  await waitFor(() => expect(result.current.question).toMatchObject({ bytes: 5 }))
  act(() => answerQuestion(false))
  await act(async () => {})
  expect(result.current.state).toBeNull()
  expect(put).not.toHaveBeenCalled()
})

it('asks before failed photos are sent again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const result = shown()
  noteMobileData(free)
  put.mockRejectedValue(Object.assign(new Error('Too large'), { status: 413 }))
  act(() => startImport([photo()], client))
  await waitFor(() => expect(result.current.state?.failed).toHaveLength(1))
  put.mockClear()
  noteMobileData(metered)
  act(() => retryImport(client))
  await waitFor(() => expect(result.current.question).toMatchObject({ bytes: 5 }))
  act(() => answerQuestion(false))
  await act(async () => {})
  expect(put).not.toHaveBeenCalled()
  expect(result.current.state?.failed).toHaveLength(1)
})

it('lets shared photos wait as well, and goes on by itself or after a yes', async () => {
  const result = shown()
  const onHalt = vi.fn()
  noteMobileData(free)
  put.mockImplementation(hang)
  const gate = new DataGate(() => 5)
  const ended = importPhotos([photo()], { gate, onHalt })
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  act(() => noteMobileData(metered))
  await waitFor(() => expect(onHalt).toHaveBeenLastCalledWith('metered'))

  put.mockResolvedValue({ ok: true, bytes: 5, status: 'READY' })
  const opened = gate.open()
  await waitFor(() => expect(result.current.question).not.toBeNull())
  act(() => answerQuestion(true))
  await opened
  tellChange()
  expect(await ended).toEqual([])
  expect(onHalt).toHaveBeenLastCalledWith(null)
  expect(put).toHaveBeenCalledTimes(2)
})
