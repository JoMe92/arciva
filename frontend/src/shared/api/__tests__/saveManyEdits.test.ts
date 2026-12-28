import { afterEach, expect, it, vi } from 'vitest'
import { saveManyEdits } from '../assets'

afterEach(() => vi.unstubAllGlobals())

it('says what was removed, as the server keeps what is not mentioned', async () => {
  const fetch = vi.fn(async () => new Response('{"items": [], "refused": []}', { status: 200 }))
  vi.stubGlobal('fetch', fetch)
  const lut = { externalId: 'x', name: 'Film', intensity: 1 }
  await saveManyEdits('p1', [{ assetId: 'a1', adjustments: { lut } }])
  const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
  expect(JSON.parse(init.body as string).items[0].adjustments).toEqual({
    film: null,
    layers: [],
    retouch: [],
    ownProfile: null,
    calibration: null,
    neutral: null,
    look: null,
    lut,
  })
})
