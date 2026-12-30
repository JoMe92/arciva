import { describe, expect, it, vi } from 'vitest'
import {
  areQuickFixStatesEqual,
  copyChangedGroups,
  createDefaultQuickFixState,
  createLayerLook,
  focusLayer,
  groupsToCopy,
  hasLayerLook,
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
  isReversed,
  MAX_LAYERS,
  MAX_MASK_PARTS,
  moveLayer,
  MAX_STROKES,
  paintMask,
  partFor,
  partOfTool,
  withPartAt,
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
  it('checks what can be pasted without creating grain for another photo', () => {
    const source = withLayers(layer('gradient'), layer('brush', 'brush'))
    source.grain.seed = 123
    const random = vi.spyOn(crypto, 'getRandomValues')
    try {
      expect(groupsToCopy(source).map(({ group }) => group)).toEqual(['grain', 'layers'])
      expect(hasPortableLook(source)).toBe(true)
      expect(random).not.toHaveBeenCalled()
    } finally {
      random.mockRestore()
    }
  })

  it('offers framing separately and leaves out layers with any painted or found part', () => {
    const found = layer('sky')
    found.mask.push({ type: 'image', image: 'sky', quarters: 0, feather: 0 })
    const source = withLayers(found, layer('brush', 'brush'))
    source.retouch = [heal]
    expect(groupsToCopy(source)).toEqual([])
    source.crop.rotation = 2
    source.geometry.flipHorizontal = true
    expect(groupsToCopy(source).map(({ group }) => group)).toEqual(['crop', 'geometry'])
    expect(hasPortableLook(source)).toBe(false)
    source.layers.push(layer('light'))
    expect(hasPortableLook(source)).toBe(true)
  })

  it('requires a choice for film and calibration but lets a profile travel with a look', () => {
    const source = quickFixStateFromApi({
      film: { kind: 'bw', black: [0, 0, 0], white: [1, 1, 1] },
      neutral: [1, 1, 1],
    })!
    expect(groupsToCopy(source).map(({ group }) => group)).toEqual(['film', 'calibration'])
    expect(hasPortableLook(source)).toBe(false)
    source.profile.id = 'chrome'
    expect(hasPortableLook(source)).toBe(true)
  })

  it('keeps defaults independent when reading and writing several layers', () => {
    const saved = quickFixStateToPayload(withLayers(layer('a'), layer('b')))
    const first = quickFixStateFromApi(saved)!
    first.layers[0].look.exposure.exposure = 0.5
    expect(first.layers.map(hasLayerLook)).toEqual([true, false])
    expect(quickFixStateToPayload(first).layers[1].adjustments).toEqual({})
    expect(quickFixStateFromApi(saved)!.layers.map(hasLayerLook)).toEqual([false, false])
    expect(createLayerLook().exposure.exposure).toBe(0)
  })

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

  it('keeps other photos’ gradients when only a portrait mask changes under Edit all', () => {
    const own = withLayers(layer('gradient'), layer('brush', 'brush'))
    const eyes = layer('eyes')
    eyes.mask = [{ type: 'image', image: 'a'.repeat(64), quarters: 0, feather: 0 }]
    const portrait = withLayers(eyes)
    expect(copyChangedGroups(withLayers(), portrait, own)).toEqual(own)
    expect(copyChangedGroups(portrait, withLayers({ ...eyes, opacity: 0.3 }), own)).toEqual(own)
    expect(copyChangedGroups(portrait, withLayers(), own)).toEqual(own)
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
    expect(freeName('Br\u00ADush', [layer('Brush')])).toBe('Brush 2')
    expect(freeName('Brush', [layer('Brush'), layer('Brush 2')])).toBe('Brush 3')
    expect(freeName('Brush 2', [layer('Brush'), layer('Brush 2')])).toBe('Brush 3')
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
    expect(invertMask([])).toEqual(emptyMask())
    const hole = { ...createMaskPart('brush'), op: 'subtract' as const }
    expect(invertMask([hole])).toEqual([{ ...hole, op: 'add', invert: undefined }])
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
  const takes = (part: MaskPart): MaskPart => ({ ...part, op: 'subtract' })

  it('is the one that does the same already', () => {
    expect(partFor([gradient, circle], 'linear', false)).toEqual({ at: 0, isNew: false })
    expect(partFor([gradient, takes(circle)], 'radial', true)).toEqual({ at: 1, isNew: false })
    expect(partFor([gradient], 'radial', true)).toEqual({ at: 1, isNew: true })
  })

  it('takes the place of a brush that has painted nothing', () => {
    expect(partFor([gradient, takes(brush)], 'radial', true)).toEqual({ at: 1, isNew: true })
    expect(withPartAt([gradient, takes(brush)], 1, circle)).toEqual([gradient, circle])
  })

  it('is missing if the mask is full', () => {
    const full = Array.from({ length: MAX_MASK_PARTS }, () => gradient)
    expect(partFor(full, 'radial', false)).toBeNull()
    expect(partFor(full, 'linear', false)).toEqual({ at: MAX_MASK_PARTS - 1, isNew: false })
  })

  it('is a draft until it is used, which never replaces another one', () => {
    const tool = { part: 1, draft: circle }
    expect(partOfTool([gradient], tool)).toBe(circle)
    const moved = { ...circle, center: [0.1, 0.1] } as MaskPart
    const used = withPartAt([gradient], 1, moved)
    expect(partOfTool(used, tool)).toBe(moved)
    expect(withPartAt([gradient, gradient], 1, circle)).toEqual([gradient, gradient, circle])
  })
})

/**
 * What the renderer makes of a mask at one place of the photo, where every stroke has the
 * strength `opacity`, and the first part of another kind is worth `under`.
 */
function strength(mask: MaskPart[], under: number) {
  let total = !mask.length || (mask[0].op ?? 'add') !== 'add' ? 1 : 0
  for (const part of mask) {
    let value = under
    if (part.type === 'brush') {
      value = 0
      for (const { opacity, erase } of part.strokes) value += ((erase ? 0 : 1) - value) * opacity
    }
    if (part.invert) value = 1 - value
    if (part.op === 'subtract') total *= 1 - value
    else if (part.op === 'intersect') total *= value
    else total = Math.max(total, value)
  }
  return total
}

describe('painting on a mask', () => {
  const stroke = (opacity: number) => ({
    ...{ points: [0.5, 0.5], radius: 0.1, hardness: 1, erase: false },
    opacity,
  })
  const linear = createMaskPart('linear')
  /** Adds and takes away in turn, with strokes of different strength. */
  const strokes: [number, boolean][] = [
    [0.5, true],
    [0.3, false],
    [1, true],
    [0.6, false],
    [0.25, true],
    [0.5, false],
    [1, false],
    [0.4, true],
  ]
  const starts: [string, MaskPart[]][] = [
    ['the whole photo', []],
    ['an empty brush', emptyMask()],
    ['a gradient', [linear]],
    ['an inverted gradient', [{ ...linear, invert: true }]],
    ['two gradients', [linear, { ...linear, op: 'subtract' }]],
  ]

  it.each(starts)('has the result of painting on what is there: %s', (_, start) => {
    for (const under of [0, 1]) {
      let mask = start
      let wanted = strength(start, under)
      for (const [opacity, remove] of [...strokes, ...strokes, ...strokes, ...strokes]) {
        mask = paintMask(mask, stroke(opacity), remove)!.mask
        wanted += ((remove ? 0 : 1) - wanted) * opacity
        expect(strength(mask, under)).toBeCloseTo(wanted, 6)
      }
      // However often both change, no more than one of each is needed.
      expect(mask.length).toBeLessThanOrEqual(start.length + 2)
    }
  })

  it('keeps all strokes of a brush in one area, in their order', () => {
    const first = paintMask(emptyMask(), stroke(1), false)!
    const second = paintMask(first.mask, stroke(1), true)!
    expect(second.mask).toMatchObject([{ strokes: [{ erase: false }, { erase: true }] }])
    // Inverted, the brush has to do the opposite.
    const inverted = paintMask(invertMask(second.mask), stroke(1), true)!
    expect(inverted.mask).toMatchObject([{ strokes: [{}, {}, { erase: false }] }])
    expect(strength(inverted.mask, 0)).toBe(0)
  })

  it('goes on with masks of before that changed often, and leaves their areas alone', () => {
    const brush = (op: 'add' | 'subtract'): MaskPart => ({
      ...{ type: 'brush', op },
      strokes: [stroke(1)],
    })
    const old = [linear, brush('subtract'), brush('add'), brush('subtract'), brush('add')]
    const { mask, at } = paintMask(old, stroke(0.5), true)!
    expect(mask.slice(0, 3)).toEqual(old.slice(0, 3))
    expect(mask).toHaveLength(5)
    expect(at).toBe(3)
    expect(strength(mask, 0)).toBeCloseTo(0.5, 6)
  })

  it('stays inside of what limits the mask', () => {
    const luma: MaskPart = { ...createMaskPart('luma'), op: 'intersect' }
    const { mask } = paintMask([...emptyMask(), luma], stroke(1), false)!
    expect(mask).toMatchObject([{ type: 'brush', strokes: [{}] }, { type: 'luma' }])
  })

  it('never does the opposite when there is no room', () => {
    const full = Array.from({ length: MAX_MASK_PARTS }, () => linear)
    expect(paintMask(full, stroke(1), false)).toBeNull()
    expect(paintMask(full, stroke(1), true)).toBeNull()
    // The server takes only so many strokes in one area.
    const many: MaskPart = {
      type: 'brush',
      strokes: Array.from({ length: MAX_STROKES }, () => stroke(1)),
    }
    const next = paintMask([many], stroke(1), true)!
    expect(next.mask).toMatchObject([many, { op: 'subtract' }])
    expect(strength(next.mask, 0)).toBe(0)
  })
})
