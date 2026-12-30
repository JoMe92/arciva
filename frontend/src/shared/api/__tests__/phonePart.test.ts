import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { canReadPhonePart, fetchPhonePart } from '../phonePart'

const request = vi.fn<typeof fetch>()
const preview = '/_phone/library/one-1?size=2048'
const part = { x: 0.1, y: 0, width: 0.4, height: 0.5, photo_width: 4000, adjustments: null }
const signal = new AbortController().signal

beforeEach(() => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true, plugins: ['ArcivaLibrary'] })
  vi.stubGlobal('fetch', request.mockReset())
})
afterEach(() => vi.unstubAllGlobals())

it('only covers an unmodified local JPEG preview of the same photo on Android', () => {
  expect(canReadPhonePart('one-1', 'A.JPEG', preview)).toBe(true)
  expect(canReadPhonePart('one-1', 'A.jpg', window.location.origin + preview)).toBe(true)
  expect(canReadPhonePart('one-1', 'A.jpg', 'https://other.invalid' + preview)).toBe(false)
  expect(canReadPhonePart('one-1', 'A.jpg', 'blob:edited')).toBe(false)
  expect(canReadPhonePart('two', 'A.jpg', preview)).toBe(false)
  for (const name of ['raw.dng', 'movie.mp4', 'old.heic', 'screen.png'])
    expect(canReadPhonePart('one-1', name, preview)).toBe(false)
  vi.stubGlobal('Capacitor', undefined)
  expect(canReadPhonePart('one-1', 'A.jpg', preview)).toBe(false)
})

it('asks the WebView for just the rectangle and returns binary data', async () => {
  request.mockResolvedValue(new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } }))
  const file = await fetchPhonePart('one-1', part, signal)
  expect(file.size).toBe(4)
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/_phone/library/region/one-1?part=0.1,0,0.4,0.5,4000',
    { signal, mode: 'same-origin', credentials: 'omit', redirect: 'error', cache: 'no-store' }
  )
})

it('does not send paths, edits or requests outside Android', async () => {
  for (const id of ['../file', 'other?size=1', 'content://media/1', 'a/b'])
    await expect(fetchPhonePart(id, part, signal)).rejects.toThrow()
  const edited = { ...part, adjustments: { exposure: 1 } }
  await expect(fetchPhonePart('one-1', edited, signal)).rejects.toThrow()
  vi.stubGlobal('Capacitor', undefined)
  await expect(fetchPhonePart('one-1', part, signal)).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})

it('keeps failures local, including revocation, unsupported files and an older bridge', async () => {
  for (const status of [403, 404, 415, 507, 200]) {
    request.mockResolvedValueOnce(new Response('no picture', { status }))
    await expect(fetchPhonePart('one-1', part, signal)).rejects.toThrow()
  }
  expect(request).toHaveBeenCalledTimes(5)
  for (const [url] of request.mock.calls) expect(url).toMatch(/^\/_phone\/library\/region\//)
})

it('discards a late reply even when the WebView could not interrupt its decoder', async () => {
  const controller = new AbortController()
  request.mockResolvedValue(new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } }))
  const late = fetchPhonePart('one-1', part, controller.signal)
  controller.abort()
  await expect(late).rejects.toMatchObject({ name: 'AbortError' })
  await expect(fetchPhonePart('one-1', part, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  })
  expect(request).toHaveBeenCalledOnce()
})
