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
  expect(ask).toHaveBeenLastCalledWith(undefined)
  await wait(20_000)
  expect(ask).toHaveBeenCalledTimes(1)

  act(() => expectChanges())
  await wait(1_000)
  expect(ask).toHaveBeenLastCalledWith('a')
  await wait(3_000)
  expect(ask).toHaveBeenLastCalledWith('b')
  expect(apply).toHaveBeenLastCalledWith(answer('d'), expect.objectContaining({ finished: true }))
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
  expect(ask.mock.calls).toEqual([[undefined], ['a'], ['a'], ['a']])
  error.mockRestore()
})
