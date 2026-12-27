import { afterEach, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { pictureFailed, useUnreadable } from '../phonePictures'

const answers = (status: number) => {
  const ask = vi.fn(async () => new Response(null, { status }))
  vi.stubGlobal('fetch', ask)
  return ask
}
const address = (id: string, size = 256) => `/_phone/library/${id}?size=${size}`
afterEach(() => vi.unstubAllGlobals())

it('tells every size of a photo that the phone cannot read it', async () => {
  const ask = answers(415)
  const grid = renderHook(() => useUnreadable(address('text')))
  const large = renderHook(() => useUnreadable(address('text', 2048)))
  expect(grid.result.current).toBe(false)
  await act(() => pictureFailed(address('text')))
  expect([grid.result.current, large.result.current]).toEqual([true, true])
  await act(() => pictureFailed(address('text', 2048)))
  expect(ask).toHaveBeenCalledTimes(1)
})

it.each([404, 403, 500, 507])('does not call a photo damaged after %s', async (status) => {
  answers(status)
  const { result } = renderHook(() => useUnreadable(address(`away-${status}`)))
  await act(() => pictureFailed(address(`away-${status}`)))
  expect(result.current).toBe(false)
})

it('leaves pictures of the server alone', async () => {
  const ask = answers(415)
  await pictureFailed('/v1/assets/a/thumbs/256')
  expect(ask).not.toHaveBeenCalled()
  expect(renderHook(() => useUnreadable('/v1/assets/a/thumbs/256')).result.current).toBe(false)
})
