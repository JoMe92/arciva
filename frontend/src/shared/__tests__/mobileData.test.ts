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
    if (method === 'may') return { allowed: options.bytes < 100, reason: 'metered' }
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

  it('never asks for pictures of the phone itself', () => {
    noteMobileData(saving)
    const { result } = renderHook(() => usePicture('/_phone/library/1?size=256'))
    expect(result.current).toBe('load')
    expect(callNative).not.toHaveBeenCalled()
  })

  it('loads only what is missing', async () => {
    noteMobileData(saving)
    const { result } = renderHook(() => useMissing(paths))
    await waitFor(() => expect(result.current).toBe(1))
    expect(await loadMissing(paths)).toBe(0)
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
  expect(await loadMissing(many)).toBe(0)
  expect(loads()).toHaveLength(3)
  callNative.mockClear()
  callNative.mockResolvedValue({ loaded: 300, failed: 2, skipped: 698 })
  expect(await loadMissing(many)).toBe(2)
  expect(loads()).toHaveLength(1)
})

describe('the question before something large', () => {
  it('is not asked on Wi-Fi, in a browser, or for what fits', async () => {
    expect(await askBefore(1e9)).toBe(true)
    noteMobileData({ ...saving, network: 'free', state: 'full', reason: null })
    expect(await askBefore(1e9)).toBe(true)
    expect(callNative).not.toHaveBeenCalled()
    noteMobileData(saving)
    expect(await askBefore(50)).toBe(true)
  })

  it('waits for the answer of the user, and a newer question ends an older one', async () => {
    noteMobileData(saving)
    const { result } = renderHook(() => useDataQuestion())
    const first = askBefore(5_000)
    await waitFor(() => expect(result.current).toMatchObject({ bytes: 5_000, reason: 'metered' }))
    const second = askBefore(6_000)
    expect(await first).toBe(false)
    await waitFor(() => expect(result.current?.bytes).toBe(6_000))
    act(() => answerQuestion(true))
    expect(await second).toBe(true)
    expect(result.current).toBeNull()
  })
})
