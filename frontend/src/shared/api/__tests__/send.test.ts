import { afterEach, expect, it, vi } from 'vitest'
import { request } from '../request'
import { NO_CONNECTION, send } from '../send'

afterEach(() => vi.unstubAllGlobals())

it('says in words that the server cannot be reached', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  await expect(request('/v1/x', { method: 'POST' })).rejects.toThrow(NO_CONNECTION)
})

it('leaves an end that was asked for as it is', async () => {
  const aborted = new DOMException('Aborted', 'AbortError')
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(aborted))
  await expect(send('/v1/x')).rejects.toBe(aborted)
})

it('does not show a page of a proxy or a bare number', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 }))
  )
  await expect(request('/v1/x', { method: 'POST' })).rejects.toMatchObject({
    message: 'The server has a problem. Try again in a moment. (502)',
    status: 502,
  })
})
