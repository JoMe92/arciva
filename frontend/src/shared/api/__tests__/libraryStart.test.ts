import { afterEach, expect, it, vi } from 'vitest'
import { startPage } from '../../../app/pages'
import { FIRST_LIBRARY_PHOTOS, fetchImageHubAssets } from '../hub'

vi.mock('../../../pages/Library', () => ({ default: () => null }))

afterEach(() => vi.unstubAllGlobals())

it('asks for the first photos of the library only once', async () => {
  const page = { assets: [], total: 0 }
  const fetch = vi.fn(async (url: string) => {
    void url
    return new Response(JSON.stringify(page))
  })
  vi.stubGlobal('fetch', fetch)
  startPage('/library')

  await expect(fetchImageHubAssets({ mode: 'all', limit: FIRST_LIBRARY_PHOTOS })).resolves.toEqual(
    page
  )
  expect(fetch.mock.calls.filter(([url]) => url.includes('/v1/image-hub/assets'))).toHaveLength(1)
})
