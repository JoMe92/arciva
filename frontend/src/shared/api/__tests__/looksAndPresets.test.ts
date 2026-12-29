import { afterEach, expect, it, vi } from 'vitest'
import { addLayerPreset, fetchLayerPresets, updateLayerPreset } from '../layerPresets'
import { fetchLooks, saveLook, updateLook } from '../looks'
import { NEW_EDITS } from '../newEdits'
import { askKeepsNewEdits } from '../oldServer'

afterEach(() => vi.unstubAllGlobals())

function answer(status: number, body: unknown) {
  const fetch = vi.fn(async (..._: [string, RequestInit?]) => Response.json(body, { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const look = { id: '1', name: 'Evening', adjustments: {} }

it('reads looks of a server without groups', async () => {
  answer(200, [look, { ...look, category: 'Travel' }])
  expect((await fetchLooks()).map(({ category }) => category)).toEqual(['', 'Travel'])
  answer(200, look)
  expect((await saveLook({ name: 'Evening', adjustments: {} })).category).toBe('')
})

it('changes a look, and says if the server is too old for it', async () => {
  await askKeepsNewEdits(async () => Response.json({ features: [NEW_EDITS] }))
  const fetch = answer(200, { ...look, category: 'Travel' })
  expect((await updateLook('1', { category: 'Travel' })).category).toBe('Travel')
  const [path, init] = fetch.mock.calls[0]
  expect(path).toMatch(/\/v1\/looks\/1$/)
  expect(init).toMatchObject({ method: 'PATCH', body: '{"category":"Travel"}' })
  answer(405, { detail: 'Method Not Allowed' })
  await expect(updateLook('1', { name: 'x' })).rejects.toThrow('Update Arciva on the server')
  answer(409, { detail: 'There is a look with this name already.' })
  await expect(updateLook('1', { name: 'x' })).rejects.toThrow('with this name already')
})

it('has no templates if the server does not know them', async () => {
  answer(404, { detail: 'Not Found' })
  expect(await fetchLayerPresets()).toEqual([])
  await expect(addLayerPreset({ name: 'Sky' })).rejects.toThrow('Update Arciva on the server')
  answer(500, { detail: 'Broken' })
  await expect(fetchLayerPresets()).rejects.toThrow('Broken')
})

it('moves a template', async () => {
  const fetch = answer(200, {})
  await updateLayerPreset('1', { position: 0 })
  const [path, init] = fetch.mock.calls[0]
  expect(path).toMatch(/\/v1\/layer-presets\/1$/)
  expect(init).toMatchObject({ method: 'PATCH', body: '{"position":0}' })
})
