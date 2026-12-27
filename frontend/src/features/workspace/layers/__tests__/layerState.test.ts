import { describe, expect, it } from 'vitest'
import {
  areQuickFixStatesEqual,
  copyChangedGroups,
  createDefaultQuickFixState,
  createLayerLook,
  focusLayer,
  hasLook,
  hasPortableLook,
  quickFixStateFromApi,
  quickFixStateToPayload,
  unfocusLayer,
  withFraming,
  withoutLook,
} from '../../quickFixState'
import {
  createMaskPart,
  emptyMask,
  freeName,
  invertMask,
  isBlank,
  isReversed,
  MAX_LAYERS,
  MAX_MASK_PARTS,
  moveLayer,
  partFor,
  withNewPart,
} from '../layerState'
import type { Layer, MaskPart, MaskType, RetouchStep } from '../types'

const layer = (id: string, type: Exclude<MaskType, 'image'> = 'linear'): Layer => ({
  id,
  name: id,
  enabled: true,
  opacity: 0.8,
  look: createLayerLook(),
  mask: [createMaskPart(type)],
})
const heal: RetouchStep = {
  type: 'heal',
  strokes: [{ points: [0.1, 0.2], radius: 0.02, hardness: 0.5, opacity: 1, erase: false }],
  offset: [0.1, 0],
  opacity: 1,
}
const withLayers = (...layers: Layer[]) => ({ ...createDefaultQuickFixState(), layers })

describe('layers in the edits of a photo', () => {
  it('survive saving', () => {
    const sky = layer('sky')
    sky.look.exposure.exposure = -0.5
    sky.look.detail.clarity = 0.4
    const state = { ...withLayers(sky, layer('face', 'brush')), retouch: [heal] }
    const payload = quickFixStateToPayload(state)
    expect(payload.layers[0].adjustments).toEqual({
      exposure: { ...sky.look.exposure },
      clarity: { amount: 0.4 },
    })
    expect(payload.layers[0]).not.toHaveProperty('look')
    const loaded = quickFixStateFromApi(JSON.parse(JSON.stringify(payload)))
    expect(areQuickFixStatesEqual(loaded, state)).toBe(true)
  })

  it('can be edited like the whole photo', () => {
    const state = withLayers(layer('sky'), layer('face'))
    state.exposure.exposure = 1
    const focused = focusLayer(state, 'face')
    expect(focused.exposure.exposure).toBe(0)
    const next = unfocusLayer(state, 'face', {
      ...focused,
      exposure: { ...focused.exposure, exposure: 0.3 },
    })
    expect(next.exposure.exposure).toBe(1)
    expect(next.layers.map(({ look }) => look.exposure.exposure)).toEqual([0, 0.3])
    expect(focusLayer(state, 'gone')).toBe(state)
  })

  it('go to other photos unless they were painted in this one', () => {
    const own = { ...withLayers(layer('own', 'brush'), layer('old')), retouch: [heal] }
    const look = { ...withLayers(layer('sky'), layer('face', 'brush')), retouch: [heal, heal] }
    const pasted = withFraming(look, own)
    expect(pasted.layers.map(({ id }) => id)).toEqual(['sky', 'own'])
    expect(pasted.retouch).toHaveLength(1)

    const before = withLayers()
    const batch = copyChangedGroups(before, look, own)
    expect(batch.layers.map(({ id }) => id)).toEqual(['sky', 'own'])
    expect(batch.retouch).toHaveLength(1)

    const painted = withLayers(layer('face', 'brush'))
    expect(hasLook(painted)).toBe(true)
    expect(hasPortableLook(painted)).toBe(false)
    expect(withoutLook(own)).toMatchObject({ layers: [], retouch: [] })
  })
})

describe('the list of layers', () => {
  it('moves layers within its ends', () => {
    const list = [layer('a'), layer('b')]
    expect(moveLayer(list, 'a', 1).map(({ id }) => id)).toEqual(['b', 'a'])
    expect(moveLayer(list, 'a', -1)).toBe(list)
    expect(moveLayer(list, 'b', 1)).toBe(list)
  })

  it('gives each layer a name of its own', () => {
    expect(freeName('Brush', [])).toBe('Brush')
    expect(freeName('Brush', [layer('Brush'), layer('Brush 2')])).toBe('Brush 3')
  })

  it('never holds more layers than the server takes', () => {
    const many = Array.from({ length: MAX_LAYERS }, (_, index) => layer(`${index}`))
    const pasted = withFraming(withLayers(...many), withLayers(layer('own', 'brush')))
    expect(pasted.layers).toHaveLength(MAX_LAYERS)
    expect(pasted.layers.at(-1)?.id).toBe('own')
  })
})

describe('a mask', () => {
  const [linear, radial] = [createMaskPart('linear'), createMaskPart('radial')]

  it('is inverted as a whole', () => {
    expect(invertMask([linear])).toEqual([{ ...linear, op: 'add', invert: true }])
    // Not (a or b), and not (a without b).
    const added = invertMask([linear, { ...radial, op: 'add' }])
    expect(added).toMatchObject([{ invert: true }, { op: 'intersect', invert: true }])
    expect(invertMask(added)).toMatchObject([{ invert: false }, { op: 'add', invert: false }])
    const without = invertMask([linear, { ...radial, op: 'subtract' }])
    expect(without).toMatchObject([{ invert: true }, { op: 'add' }])
    expect(without[1].invert).toBeFalsy()
  })

  it('that covers everything is inverted to one that covers nothing', () => {
    expect(isBlank(invertMask([]))).toBe(true)
    const hole = { ...createMaskPart('brush'), op: 'subtract' as const }
    expect(invertMask([hole])).toEqual([{ ...hole, op: 'add', invert: undefined }])
  })

  it('gets a new part in the place of an empty brush', () => {
    expect(withNewPart(emptyMask(), linear)).toEqual([linear])
    expect(withNewPart([linear], radial)).toEqual([linear, radial])
    expect(withNewPart(emptyMask(), { ...linear, op: 'subtract' })).toHaveLength(2)
  })

  it('is painted the other way round in a part that takes away', () => {
    expect(isReversed(linear)).toBe(false)
    expect(isReversed({ ...linear, invert: true })).toBe(true)
    expect(isReversed({ ...linear, op: 'subtract' })).toBe(true)
    expect(isReversed({ ...linear, op: 'subtract', invert: true })).toBe(false)
  })
})

describe('the part with which a tool goes on', () => {
  const [gradient, brush, circle] = [
    createMaskPart('linear'),
    createMaskPart('brush'),
    createMaskPart('radial'),
  ]
  const painted: MaskPart = { type: 'brush', strokes: heal.type === 'heal' ? heal.strokes : [] }
  const takes = (part: MaskPart): MaskPart => ({ ...part, op: 'subtract' })

  it('is the one that does the same already', () => {
    expect(partFor([gradient, painted], 'linear', false)).toEqual({ at: 0 })
    expect(partFor([gradient, takes(circle)], 'radial', true)).toEqual({ at: 1 })
    // What only the brush has made, the brush also erases.
    expect(partFor([painted], 'brush', true)).toEqual({ at: 0 })
  })

  it('is a new one on top if a later part would undo the strokes', () => {
    expect(partFor([painted, takes(circle)], 'brush', false)).toEqual({
      mask: [painted, takes(circle), { ...brush, op: 'add' }],
    })
    expect(partFor([gradient], 'brush', true)).toEqual({ mask: [gradient, takes(brush)] })
  })

  it('takes the place of a brush that has painted nothing', () => {
    expect(partFor([gradient, takes(brush)], 'radial', true)).toEqual({
      mask: [gradient, takes(circle)],
    })
  })

  it('is missing if the mask is full', () => {
    const full = Array.from({ length: MAX_MASK_PARTS }, () => gradient)
    expect(partFor(full, 'radial', false)).toBeNull()
    expect(partFor(full, 'linear', false)).toEqual({ at: MAX_MASK_PARTS - 1 })
  })
})
