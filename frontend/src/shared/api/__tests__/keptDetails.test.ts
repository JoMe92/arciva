import { afterEach, expect, it, vi } from 'vitest'
import { getAsset } from '../assets'

afterEach(() => vi.unstubAllGlobals())

it('says whether the details of a photo come from the phone', async () => {
  const answer = (headers?: HeadersInit) => new Response('{"id": "a"}', { headers })
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(answer({ 'X-Arciva-Kept': '1' }))
      .mockResolvedValueOnce(answer())
  )
  expect(await getAsset('a')).toEqual({ id: 'a', kept: true })
  expect(await getAsset('a')).toEqual({ id: 'a' })
})
