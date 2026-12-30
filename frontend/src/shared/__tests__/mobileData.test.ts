import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { MobileDataStatus } from '../offline'

const { callNative } = vi.hoisted(() => ({ callNative: vi.fn() }))
vi.mock('../native', async (original) => ({
  ...(await original<typeof import('../native')>()),
  callNative,
  hasPlugin: () => true,
  isNative: () => true,
}))
import {
  answerQuestion,
  askBefore,
  loadMissing,
  noteMobileData,
  permission,
  resetMobileData,
  startMobileData,
  useDataQuestion,
  useHoldsBack,
  useMissing,
  usePicture,
} from '../mobileData'

const saving: MobileDataStatus = {
  network: 'metered',
  saver: false,
  choice: 'lists',
  limitBytes: 1000,
  state: 'saving',
  reason: 'metered',
  used: { total: 0, pictures: 0, uploads: 0 },
  allowed: null,
}
const paths = ['/v1/a.jpg', '/v1/b.jpg']

beforeEach(() => {
  resetMobileData()
  callNative.mockReset()
  callNative.mockImplementation(async (_plugin, method, options) => {
    if (method === 'status') return { connected: true, projects: [], data: saving }
    if (method === 'has')
      return { here: options.paths.filter((path: string) => path === '/v1/a.jpg') }
    if (method === 'may')
      return { allowed: options.bytes !== null && options.bytes < 100, reason: 'metered' }
    if (method === 'permit') return { id: '7' }
    if (method === 'load') return { loaded: options.paths.length, failed: 0, skipped: 0 }
  })
})
afterEach(resetMobileData)

describe('pictures with mobile data', () => {
  it('loads everything if the app does not know about mobile data', () => {
    const { result } = renderHook(() => [usePicture(paths[1]), useHoldsBack()])
    expect(result.current).toEqual(['load', false])
    expect(callNative).not.toHaveBeenCalled()
  })

  it('asks the app once for many tiles, and follows what arrives', async () => {
    startMobileData()
    const { result } = renderHook(() => ({
      tiles: [usePicture(paths[0]), usePicture(paths[1])],
      missing: useMissing(paths),
    }))
    await waitFor(() => expect(result.current).toEqual({ tiles: ['load', 'missing'], missing: 1 }))
    expect(callNative.mock.calls.filter(([, method]) => method === 'has')).toHaveLength(1)

    act(() => {
      window.dispatchEvent(Object.assign(new Event('arciva:pictures'), { paths: [paths[1]] }))
    })
    expect(result.current.missing).toBe(0)
    act(() => {
      const data = { ...saving, state: 'full', reason: null }
      window.dispatchEvent(Object.assign(new Event('arciva:data'), { data }))
    })
    expect(result.current.tiles).toEqual(['load', 'load'])
  })

  // With a server, the address is a whole one.
  it.each(['', 'https://photos.example'])(
    'never asks for pictures of the phone itself, at %j',
    (base) => {
      noteMobileData({ ...saving, state: 'none' })
      const url = `${base}/_phone/library/1?size=2048`
      const { result } = renderHook(() => ({ tile: usePicture(url), missing: useMissing([url]) }))
      expect(result.current).toEqual({ tile: 'load', missing: 0 })
      expect(callNative).not.toHaveBeenCalled()
    }
  )

  it('loads only what is missing', async () => {
    noteMobileData(saving)
    const { result } = renderHook(() => useMissing(paths))
    await waitFor(() => expect(result.current).toBe(1))
    expect(await loadMissing(paths)).toEqual({ failed: 0, full: false })
    expect(callNative).toHaveBeenCalledWith('ArcivaOffline', 'load', { paths: [paths[1]] })
  })

  it('names paths to the app, also for pictures with the address of the server', async () => {
    startMobileData()
    const urls = paths.map((path) => `${window.location.origin}${path}`)
    const { result } = renderHook(() => ({ tile: usePicture(urls[0]), missing: useMissing(urls) }))
    await waitFor(() => expect(result.current).toEqual({ tile: 'load', missing: 1 }))
    await loadMissing(urls)
    expect(callNative).toHaveBeenCalledWith('ArcivaOffline', 'load', { paths: [paths[1]] })
    act(() => {
      window.dispatchEvent(Object.assign(new Event('arciva:pictures'), { paths: [paths[1]] }))
    })
    expect(result.current.missing).toBe(0)
  })
})

it('ends at the amount of the month, also with many pictures', async () => {
  const many = Array.from({ length: 2_500 }, (_, index) => `/v1/${index}.jpg`)
  noteMobileData(saving)
  const { result } = renderHook(() => useMissing(many))
  await waitFor(() => expect(result.current).toBe(2_500))
  const loads = () => callNative.mock.calls.filter(([, method]) => method === 'load')
  expect(await loadMissing(many)).toEqual({ failed: 0, full: false })
  expect(loads()).toHaveLength(3)
  callNative.mockClear()
  callNative.mockResolvedValue({ loaded: 300, failed: 2, skipped: 698 })
  expect(await loadMissing(many)).toEqual({ failed: 2, full: false })
  expect(loads()).toHaveLength(1)
  callNative.mockResolvedValue({ loaded: 0, failed: 0, skipped: 1000, full: true })
  expect(await loadMissing(many)).toEqual({ failed: 0, full: true })
})

describe('the question before something large', () => {
  const free: MobileDataStatus = { ...saving, network: 'free', state: 'full', reason: null }
  const asked = (method: string) => callNative.mock.calls.filter(([, name]) => name === method)

  it('is not asked on Wi-Fi, for what fits, or by an app that counts nothing', async () => {
    noteMobileData(free)
    expect(await askBefore(1e9)).toEqual({ reason: null })
    expect(callNative).not.toHaveBeenCalled()
    noteMobileData(saving)
    expect(await askBefore(50)).toEqual({ reason: null })
    resetMobileData()
    callNative.mockResolvedValue({ connected: true, projects: [] })
    expect(await askBefore(1e9)).toEqual({ reason: null })
    expect(await askBefore(1e9)).toEqual({ reason: null })
    expect(asked('status')).toHaveLength(1)
  })

  it('looks at the network first if the page has just been opened', async () => {
    const { result } = renderHook(() => useDataQuestion())
    void askBefore(5_000)
    await waitFor(() => expect(result.current).toMatchObject({ bytes: 5_000, reason: 'metered' }))
  })

  it('is asked in doubt: if the app does not answer, and if nobody knows the size', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useDataQuestion())
    noteMobileData(saving)
    const first = askBefore(null)
    await waitFor(() => expect(result.current?.bytes).toBeNull())
    act(() => answerQuestion(false))
    expect(await first).toBeNull()
    callNative.mockRejectedValue(new Error('closed'))
    void askBefore(5)
    await waitFor(() => expect(result.current).toMatchObject({ bytes: 5, reason: 'unknown' }))
  })

  it('waits for the answer to an earlier one', async () => {
    noteMobileData(saving)
    const { result } = renderHook(() => useDataQuestion())
    const first = askBefore(5_000)
    const second = askBefore(6_000)
    await waitFor(() => expect(result.current).toMatchObject({ bytes: 5_000, reason: 'metered' }))
    act(() => answerQuestion(false))
    expect(await first).toBeNull()
    await waitFor(() => expect(result.current?.bytes).toBe(6_000))
    act(() => answerQuestion(true))
    expect(await second).toEqual({ reason: 'metered' })
    expect(result.current).toBeNull()
  })

  it('tells the app what belongs to a yes, and when it is over', async () => {
    noteMobileData(saving)
    const { result } = renderHook(() => useDataQuestion())
    const allowed = permission(5_000, ['https://home.example/v1/assets/1/video?a=1'])
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(asked('permit')).toHaveLength(0)
    act(() => answerQuestion(true))
    const { end } = (await allowed)!
    expect(asked('permit')[0][2]).toEqual({ paths: ['/v1/assets/1/video'], once: false })
    end()
    expect(asked('release')[0][2]).toEqual({ id: '7' })
  })
})

it('asks a slow phone only once per picture while a long list is being checked', async () => {
  vi.useFakeTimers()
  try {
    startMobileData()
    await vi.advanceTimersByTimeAsync(0)
    callNative.mockClear()
    const many = Array.from({ length: 2500 }, (_, i) => `/v1/${i}.jpg`)
    const pending: (() => void)[] = []
    callNative.mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(() => resolve({ here: [] }))
        })
    )
    const { result, rerender } = renderHook(() => useMissing(many))
    await act(() => vi.advanceTimersByTimeAsync(31))
    rerender()
    await act(() => vi.advanceTimersByTimeAsync(100))
    const batches = callNative.mock.calls.map(([, , { paths }]) => paths)
    // A picture can arrive before the phone answers the older question.
    act(() => {
      window.dispatchEvent(Object.assign(new Event('arciva:pictures'), { paths: [many[0]] }))
    })
    await act(async () => pending.reverse().forEach((answer) => answer()))
    expect(batches.map((part) => part.length)).toEqual([1000, 1000, 500])
    expect(batches.flat()).toEqual(many)
    expect(result.current).toBe(2499)
  } finally {
    vi.useRealTimers()
  }
})

it('does not recount a project on each render or arrival, and counts duplicate paths', async () => {
  startMobileData()
  const many = Array.from({ length: 2500 }, (_, i) => `/v1/${i}.jpg`)
  many.push(window.location.origin + many[0])
  const read = vi.fn(() => '/v1/1.jpg')
  Object.defineProperty(many, 1, { get: read })
  const { result, rerender } = renderHook((list: string[]) => useMissing(list), {
    initialProps: many,
  })
  await waitFor(() => expect(result.current).toBe(2501))
  read.mockClear()
  rerender(many)
  act(() => {
    window.dispatchEvent(Object.assign(new Event('arciva:pictures'), { paths: [many[0], many[0]] }))
  })
  expect(result.current).toBe(2499)
  expect(read).not.toHaveBeenCalled()
  rerender([many[0], '/v1/2.jpg'])
  expect(result.current).toBe(1)
  act(() => noteMobileData({ ...saving, state: 'full', reason: null }))
  expect(result.current).toBe(0)
  act(() => noteMobileData(saving))
  expect(result.current).toBe(1)
})
