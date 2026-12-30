import { afterEach, expect, it, vi } from 'vitest'
import { version } from '../../../../package.json'
import { downloadUpdate, fetchAndroidUpdate, installUpdate } from '../settings'

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('only offers a newer Android app with a release version', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  for (const tag of [version, '0.0.0', '1.2.3-beta', '1.2.3/../other', null]) {
    request.mockResolvedValueOnce(Response.json(tag && { version: tag }))
    expect(await fetchAndroidUpdate()).toBeNull()
  }
  request.mockResolvedValueOnce(Response.json({ version: '100.0.0' }))
  expect(await fetchAndroidUpdate()).toBe('100.0.0')
})

it('passes the window key only in the header and sends no package name or address', async () => {
  sessionStorage.setItem('arciva:window', 'window-key')
  const request = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', request)
  await downloadUpdate('1.2.3', new AbortController().signal)
  await installUpdate('1.2.3')
  for (const action of ['download', 'install']) {
    expect(request).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp('/v1/settings/updates/' + action + '$')),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-Arciva-Window': 'window-key' }),
        body: JSON.stringify({ version: '1.2.3' }),
      })
    )
  }
})
