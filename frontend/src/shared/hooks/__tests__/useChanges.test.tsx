import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { expectChanges, useChanges } from '../useChanges'

const answer = (until: string, processing = 0) => ({
  until,
  complete: true,
  processing,
  developing: 0,
})
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('asks more often while photos are being imported, and says when that ends', async () => {
  const ask = vi.fn().mockResolvedValue(answer('d'))
  ask.mockResolvedValueOnce(answer('a')).mockResolvedValueOnce(answer('b', 2))
  const apply = vi.fn(() => true)
  renderHook(() => useChanges(ask, apply))
  await wait(0)
  expect(ask).toHaveBeenLastCalledWith(undefined, expect.any(AbortSignal))
  await wait(20_000)
  expect(ask).toHaveBeenCalledTimes(1)

  act(() => expectChanges())
  await wait(1_000)
  expect(ask).toHaveBeenLastCalledWith('a', expect.any(AbortSignal))
  await wait(3_000)
  expect(ask).toHaveBeenLastCalledWith('b', expect.any(AbortSignal))
  expect(apply).toHaveBeenLastCalledWith(answer('d'), expect.objectContaining({ finished: true }))
})

it('asks nothing while the page is hidden, and at once when it is back', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const ask = vi.fn().mockResolvedValue(answer('a', 1))
  renderHook(() => useChanges(ask, () => true, true))
  await wait(0)
  hidden.mockReturnValue(true)
  await wait(600_000)
  expect(ask).toHaveBeenCalledTimes(1)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await wait(0)
  expect(ask).toHaveBeenCalledTimes(2)
  hidden.mockRestore()
})

it('asks for the same changes again if they were not used or the server was away', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const ask = vi.fn().mockResolvedValue(answer('c'))
  ask.mockResolvedValueOnce(answer('a', 1)).mockResolvedValueOnce(answer('b', 1))
  ask.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const apply = vi
    .fn(() => true)
    .mockReturnValueOnce(true)
    .mockReturnValueOnce(false)
  renderHook(() => useChanges(ask, apply))
  await wait(0)
  await wait(3_000)
  await wait(3_000)
  await wait(3_000)
  expect(ask.mock.calls.map(([since]) => [since])).toEqual([[undefined], ['a'], ['a'], ['a']])
  error.mockRestore()
})

it('ends its question when the page is left', async () => {
  const ask = vi.fn(
    (_since: string | undefined, _signal: AbortSignal) => new Promise<never>(() => {})
  )
  const { unmount } = renderHook(() => useChanges(ask, () => true))
  await wait(0)
  expect(ask.mock.calls[0][1].aborted).toBe(false)
  unmount()
  expect(ask.mock.calls[0][1].aborted).toBe(true)
})
