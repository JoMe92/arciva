import { expect, it } from 'vitest'
import type { LayerPreset } from '../../../../shared/api/layerPresets'
import {
  createDefaultQuickFixState,
  quickFixStateFromApi,
  renderedPayload,
} from '../../quickFixState'
import { brushRadius, brushSize, penStrength, pressStroke } from '../brush'
import { createMaskPart, MAX_STROKES, paintMask } from '../layerState'
import {
  isWaiting,
  LAYER_TEMPLATES,
  layersFrom,
  templateFrom,
  templateToSave,
  tonesOf,
  withFirstPart,
  withTones,
  type Tones,
} from '../templates'
import type { Layer, MaskPart } from '../types'

const stroke = { points: [0.5, 0.5], radius: 0.1, hardness: 0, opacity: 0.15, erase: false }
const template = (key: string) => LAYER_TEMPLATES.find((entry) => entry.key === key)!

it('changes nothing before the user has done something on the photo', () => {
  for (const entry of LAYER_TEMPLATES)
    for (const layer of layersFrom(entry, [])) {
      // An empty brush covers nothing, and the other parts only make that less.
      expect(isWaiting(layer.mask), entry.name).toBe(true)
      expect(layer.name).toBeTruthy()
    }
})

it('makes a pair to lighten and to darken, and says of a layer what it is from', () => {
  const [dark, light] = layersFrom(template('dodge-burn'), [])
  expect([dark.preset, light.preset]).toEqual(['burn', 'dodge'])
  expect(dark.look.exposure.exposure).toBe(-light.look.exposure.exposure)
  const state = { ...createDefaultQuickFixState(), layers: [dark, light] }
  expect(quickFixStateFromApi(renderedPayload(state))?.layers).toEqual([dark, light])
  // Photos from before have none.
  const { preset, ...old } = light
  expect(preset).toBe('dodge')
  const before = { ...state, layers: [old] }
  expect(quickFixStateFromApi(renderedPayload(before))?.layers).toEqual([old])
})

it('limits the light to some of the tones, and keeps what was painted', () => {
  const painted: MaskPart[] = [{ type: 'brush', strokes: [stroke] }]
  for (const tones of ['shadows', 'midtones', 'highlights', 'all'] as Tones[]) {
    const mask = withTones(withTones(painted, 'shadows'), tones)
    expect(tonesOf(mask)).toBe(tones)
    expect(mask[0]).toBe(painted[0])
    // The brush and the eraser go on in it.
    for (const remove of [false, true]) {
      const next = paintMask(mask, stroke, remove)!
      expect(next).toMatchObject({ at: 0, mask: { length: mask.length } })
      expect(tonesOf(next.mask)).toBe(tones)
    }
  }
  expect(tonesOf([...painted, createMaskPart('linear')])).toBeNull()
})

it('keeps all strokes when one area is full', () => {
  let mask: MaskPart[] = withTones([{ type: 'brush', strokes: [] }], 'shadows')
  for (let count = 0; count < MAX_STROKES + 2; count++) mask = paintMask(mask, stroke, false)!.mask
  expect(mask).toHaveLength(3)
  expect(tonesOf(mask)).toBe('shadows')
  const changed = withTones(mask, 'highlights')
  expect(tonesOf(changed)).toBe('highlights')
  expect(changed.slice(0, 2)).toEqual(mask.slice(0, 2))
})

it('puts what was found or drawn where the layer waits for it', () => {
  const [layer] = layersFrom(template('highlights'), [])
  const circle = createMaskPart('radial')
  const mask = withFirstPart(layer.mask, circle)
  expect(mask).toEqual([circle, layer.mask[1]])
  expect(isWaiting(mask)).toBe(false)
})

const own = (change: Partial<Layer>): Layer => ({
  ...layersFrom(template('highlights'), [])[0],
  ...change,
})

it('saves the edits, the kind of the mask and the brush, but nothing of the photo', () => {
  const brush = { size: 0.7, softness: 1, opacity: 0.25 }
  const painted = own({ opacity: 0.5, name: 'Lamp' })
  painted.mask = [{ type: 'brush', strokes: [stroke] }, painted.mask[1]]
  const saved = templateToSave('Lamps', [painted], () => brush)
  expect(saved).toMatchObject({ name: 'Lamps', opacity: 0.5, start: 'brush' })
  expect(saved.mask).toEqual([painted.mask[1]])
  expect(JSON.stringify(saved)).not.toContain('strokes')

  const back = templateFrom({ ...saved, id: 'p1', position: 0 } as LayerPreset)
  expect(back.layers[0].brush?.size).toBeCloseTo(0.7)
  expect(back.layers[0]).toMatchObject({ preset: 'p1', brush: { softness: 1, opacity: 0.25 } })
  const [again] = layersFrom(back, [painted])
  expect(again).toMatchObject({ name: 'Lamps', opacity: 0.5, look: painted.look })
  expect(isWaiting(again.mask)).toBe(true)
})

it('saves several layers together', () => {
  const image: MaskPart = { type: 'image', image: 'x', quarters: 0, feather: 0, invert: true }
  const circle = createMaskPart('radial')
  const layers = [own({ name: 'Around', mask: [image] }), own({ name: 'Face', mask: [circle] })]
  const saved = templateToSave('Portrait', layers, () => null)
  expect(saved.group).toMatchObject([
    { name: 'Around', start: 'background', mask: [] },
    { name: 'Face', start: 'radial', mask: [circle] },
  ])
  const back = templateFrom({ ...saved, id: 'p2', position: 0 } as LayerPreset)
  const [around, face] = layersFrom(back, [])
  expect(isWaiting(around.mask)).toBe(true)
  // A place that was saved is used again.
  expect(face.mask).toEqual([circle])
})

it('knows the size of a brush and the pressure of a pen', () => {
  for (const size of [0, 0.3, 1]) expect(brushSize(brushRadius(size))).toBeCloseTo(size)
  expect(penStrength({ pointerType: 'mouse', pressure: 0.5 })).toBeNull()
  expect(penStrength({ pointerType: 'pen', pressure: 0 })).toBeNull()
  expect(penStrength({ pointerType: 'pen', pressure: 0.2 })).toBe(0.4)
  expect(penStrength({ pointerType: 'pen', pressure: 0.5 })).toBe(1)
  expect(pressStroke(stroke, 0.3).opacity).toBe(0.3)
  expect(pressStroke(stroke, 0.1)).toBe(stroke)
})
