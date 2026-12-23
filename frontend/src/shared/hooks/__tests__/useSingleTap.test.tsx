import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DOUBLE_TAP_MS, useSingleTap } from '../useSingleTap'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const wait = () => act(() => vi.advanceTimersByTime(DOUBLE_TAP_MS))

it('tells a single tap from a double tap', () => {
  const onTap = vi.fn()
  const { result } = renderHook(() => useSingleTap(onTap))
  result.current.tapped()
  expect(onTap).not.toHaveBeenCalled()
  wait()
  expect(onTap).toHaveBeenCalledTimes(1)

  result.current.tapped()
  // The finger of the second tap.
  result.current.cancel()
  wait()
  expect(onTap).toHaveBeenCalledTimes(1)
})

it('forgets the tap when the photo is left', () => {
  const onTap = vi.fn()
  const { result, unmount } = renderHook(() => useSingleTap(onTap))
  result.current.tapped()
  unmount()
  wait()
  expect(onTap).not.toHaveBeenCalled()
})
