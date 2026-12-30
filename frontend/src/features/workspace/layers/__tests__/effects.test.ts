import { ProcessOptions } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import { expect, it } from 'vitest'
import type { LayerPreset } from '../../../../shared/api/layerPresets'
import { startRenderer } from '../../perspective/__tests__/renderer'
import {
  createDefaultQuickFixState,
  quickFixStateFromApi,
  renderedPayload,
} from '../../quickFixState'
import { createMaskPart } from '../layerState'
import {
  layersFrom,
  PHOTO_EFFECTS,
  templateFrom,
  templatePreview,
  templateToSave,
} from '../templates'

it('makes each effect portable, editable and reusable as a personal template', () => {
  const state = createDefaultQuickFixState()
  for (const effect of PHOTO_EFFECTS) {
    const layers = layersFrom(effect, [])
    expect(layers).toMatchObject([{ mask: [], preset: effect.key, enabled: true }])
    const [layer] = layers
    expect(quickFixStateFromApi(renderedPayload({ ...state, layers }))?.layers).toEqual(layers)
    const saved = templateToSave('Mine', [{ ...layer, opacity: 0.4 }], () => null)
    const own = templateFrom({ ...saved, id: 'mine', position: 0 } as LayerPreset)
    const [copy] = layersFrom(own, layers)
    expect(copy).toMatchObject({ name: 'Mine', mask: [], opacity: 0.4, look: layer.look })
    expect(copy.id).not.toBe(layer.id)
  }
})

it('previews the complete stack in order, at saved strength, without photo-specific masks', () => {
  const saved = createDefaultQuickFixState()
  const [first, second] = PHOTO_EFFECTS
  const [base] = layersFrom(first, [])
  saved.layers = [base, { ...base, id: 'paint', mask: [createMaskPart('brush')] }]
  const layers = [...first.layers, { ...second.layers[0], mask: [createMaskPart('linear')] }]
  const preview = templatePreview(saved, layers)
  expect(preview.layers).toMatchObject([
    base,
    ...layers.map(({ look, opacity, mask }) => ({ look, opacity, mask })),
  ])
  expect(templatePreview(saved, layers)).toEqual(preview)
  expect(saved.layers).toHaveLength(2)
})

it('blends an Orton glow across an edge, matching final render and leaving the original visible when hidden', async () => {
  const renderer = await startRenderer()
  const width = 128
  const height = 64
  const photo = new Uint8Array(width * height * 4)
  for (let at = 0; at < width * height; at++) {
    const gray = at % width < width / 2 ? 40 : 200
    photo.set([gray, gray, gray, 255], at * 4)
  }
  const state = createDefaultQuickFixState()
  state.layers = layersFrom(
    PHOTO_EFFECTS.find(({ key }) => key === 'orton')!,
    []
  )
  const render = async () => {
    const payload = renderedPayload(state)
    const preview = await renderer.process_frame(
      photo,
      width,
      height,
      payload,
      new ProcessOptions()
    )
    const exported = await renderer.final_render(photo, width, height, payload)
    expect(preview.data).toEqual(exported.data)
    return preview.data
  }
  const image = await render()
  const edge = (width * (height / 2) + width / 2) * 4
  expect(image[edge - 4]).toBeGreaterThan(image[edge - 64])
  expect(image[edge - 4]).toBeLessThan(image[edge])
  expect(image[edge]).toBeLessThan(image[edge + 64])
  state.layers[0].enabled = false
  expect(await render()).toEqual(photo)
})
