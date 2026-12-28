import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { forgetSharedPhotos, loadSharedPhotos, onNewSharedPhotos } from '../sharedPhotos'

const app = window as Window & { Capacitor?: unknown }
let hasNew: boolean
const calls: [method: string, options: object][] = []

beforeEach(() => {
  hasNew = false
  calls.length = 0
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_plugin: string, method: string, options: object) => {
      calls.push([method, options])
      if (method === 'hasNew') return { hasNew }
      if (method !== 'photos') return undefined
      const photo = (key: string) => ({ key, name: `${key}.heic`, type: 'image/heic' })
      return { photos: [photo('1'), photo('gone')], failed: 2 }
    },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: url === '/_phone/shared/1',
      blob: async () => new Blob(['photo']),
    }))
  )
})

afterEach(() => {
  delete app.Capacitor
  vi.unstubAllGlobals()
})

it('gets the photos from the app and counts what is missing', async () => {
  const { photos, missing, lost } = await loadSharedPhotos()
  expect(photos.map(({ key, file }) => [key, file.name, file.type])).toEqual([
    ['1', '1.heic', 'image/heic'],
  ])
  expect([missing, lost]).toEqual([1, 2])
})

it('tells the app what is done', async () => {
  await forgetSharedPhotos(['1'])
  await forgetSharedPhotos()
  expect(calls).toEqual([
    ['forget', { keys: ['1'] }],
    ['forget', {}],
  ])
})

it('tells about photos from before and while the page is open', async () => {
  const tell = vi.fn()
  hasNew = true
  const stop = onNewSharedPhotos(tell)
  await vi.waitFor(() => expect(tell).toHaveBeenCalledTimes(1))
  window.dispatchEvent(new Event('arciva:shared'))
  await vi.waitFor(() => expect(tell).toHaveBeenCalledTimes(2))
  stop()
  window.dispatchEvent(new Event('arciva:shared'))
  expect(calls).toHaveLength(2)
})

it('asks nobody in a browser', () => {
  delete app.Capacitor
  onNewSharedPhotos(vi.fn())()
  expect(calls).toHaveLength(0)
})
