import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { putUpload } from '../api/uploads'
import { contentOf, fileInFolder } from '../windowFolder'
import { isInWindow, takeWindowKey } from '../windowKey'

const asked: { url: string; body: Record<string, unknown>; headers: Headers }[] = []

const content = new Blob(['<xmp>'])

beforeEach(() => {
  asked.length = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(init.body as string) : {}
    asked.push({ url, body, headers: new Headers(init.headers) })
    if (url.includes('/download')) return { ok: true, blob: async () => content }
    const bytes = body.length ? body.offset + body.length : 150 * 1024 * 1024
    return new Response(JSON.stringify({ ok: true, bytes, status: 'PROCESSING' }))
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

const inWindow = (name: string, size: number) =>
  fileInFolder({ id: 'number', name: '2026' }, `05/${name}`, { name, size, modified: 5 })

it('takes the key of the window out of the address', () => {
  takeWindowKey()
  expect(isInWindow()).toBe(false)
  history.replaceState(null, '', '/library?q=sea#window=secret')
  takeWindowKey()
  expect(isInWindow()).toBe(true)
  expect(window.location.href).toMatch(/\/library\?q=sea$/)
})

it('takes the key without loading a module whose texts would then stay English', () => {
  const sources = import.meta.glob<string>(['/src/main.tsx', '/src/shared/windowKey.ts'], {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  expect(sources['/src/main.tsx']).toContain("from './shared/windowKey'")
  expect(sources['/src/main.tsx']).not.toContain('windowFolder')
  expect(sources['/src/shared/windowKey.ts']).not.toMatch(/^import /m)
})

it('lets the server copy a file in parts, so that a long video shows how far it is', async () => {
  const progress = vi.fn()
  const MB = 1024 * 1024
  const answer = await putUpload('a', inWindow('1.mp4', 150 * MB), 'token', progress, 0, true)
  expect(answer.status).toBe('PROCESSING')
  const place = { folder: 'number', path: '05/1.mp4' }
  expect(asked.map(({ body }) => body)).toEqual([
    { ...place, offset: 0, length: 64 * MB, finish: false },
    { ...place, offset: 64 * MB, length: 64 * MB, finish: false },
    { ...place, offset: 128 * MB, finish: true },
  ])
  expect(asked[0].url).toContain('/v1/uploads/a/from-window')
  expect(asked[0].headers.get('X-Upload-Token')).toBe('token')
  expect(progress.mock.calls.map(([sent]) => sent / MB)).toEqual([64, 128, 150])
})

it('gets the content of a file from the server, and never an empty one from the page', async () => {
  const sidecar = inWindow('1.xmp', 5)
  expect(await contentOf(sidecar)).toBe(content)
  expect(asked[0].url).toContain('folder=number&path=05%2F1.xmp')
  expect(() => sidecar.slice(0, 1)).toThrow()
  const own = new File(['own'], '1.xmp')
  expect(await contentOf(own)).toBe(own)
})
