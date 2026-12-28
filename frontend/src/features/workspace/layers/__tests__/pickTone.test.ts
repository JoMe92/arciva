import { describe, expect, it } from 'vitest'
import { createDefaultQuickFixState } from '../../quickFixState'
import { toneIn, withCurvePoint, withLevelEnd, type ToneTarget } from '../pickTone'
import { stepsBefore } from '../pointColor'

const { levels } = createDefaultQuickFixState()
const LINE = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
]

it('takes the value of the channel, or how bright the color looks', () => {
  expect(toneIn('blue', [0.1, 0.2, 0.9])).toBe(0.9)
  expect(toneIn('master', [0.5, 0.5, 0.5])).toBeCloseTo(0.5)
  expect(toneIn('luminance', [0, 1, 0])).toBeGreaterThan(toneIn('luminance', [0, 0, 1]))
})

it('sets one end of one channel, and keeps black below white', () => {
  const dark = withLevelEnd(levels, { group: 'levels', channel: 'master', end: 'black' }, 0.12)
  expect(dark.master).toMatchObject({ black: 0.12, white: 1 })
  expect(dark.red).toEqual(levels.red)
  const wrong = withLevelEnd(dark, { group: 'levels', channel: 'master', end: 'white' }, 0.05)
  expect(wrong.master.white).toBeGreaterThan(wrong.master.black)
})

it('puts a point on the line of the curve, but not twice', () => {
  const once = withCurvePoint(LINE, 0.4)
  expect(once).toEqual([LINE[0], { x: 0.4, y: 0.4 }, LINE[1]])
  expect(withCurvePoint(once, 0.405)).toBe(once)
  expect(withCurvePoint(LINE, 0.995)).toBe(LINE)
})

describe('what a tone goes through before', () => {
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 1
  state.color = { temperature: 0.2, tint: 0, saturation: 0.5, vibrance: 0 }
  state.levels.master.black = 0.2
  state.levels.red.black = 0.1
  state.curves.master = [LINE[0], { x: 0.5, y: 0.7 }, LINE[1]]
  state.curves.blue = [LINE[0], { x: 0.5, y: 0.3 }, LINE[1]]
  state.curves.luminance = [LINE[0], { x: 0.5, y: 0.4 }, LINE[1]]
  state.curves.intensity = 0.5
  const before = (target: ToneTarget) => stepsBefore(target, state, null)[0] as any

  it('has no saturation, which comes later, and not the tool itself', () => {
    const steps = before({ group: 'levels', channel: 'master', end: 'black' })
    expect(Object.keys(steps).sort()).toEqual(['color', 'exposure'])
    expect(steps.color).toMatchObject({ temperature: 0.2, saturation: 0 })
  })

  it('has the levels of all channels before those of one', () => {
    const { levels } = before({ group: 'levels', channel: 'red', end: 'white' })
    expect([levels.master.black, levels.red.black]).toEqual([0.2, 0])
  })

  it('has the curves that come earlier', () => {
    expect(before({ group: 'curves', channel: 'master' })).not.toHaveProperty('curves')
    const blue = before({ group: 'curves', channel: 'blue' })
    expect(blue.levels.red.black).toBe(0.1)
    // The strength works on the result of all curves.
    expect(blue.curves.intensity).toBe(1)
    expect(blue.curves.master.points).toHaveLength(3)
    expect(blue.curves.blue.points).toHaveLength(2)
    const light = before({ group: 'curves', channel: 'luminance' }).curves
    expect(light.intensity).toBe(0.5)
    expect(light.blue.points).toHaveLength(3)
    expect(light).not.toHaveProperty('luminance')
  })
})
