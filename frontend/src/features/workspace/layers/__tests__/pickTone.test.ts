import { expect, it } from 'vitest'
import { createDefaultQuickFixState } from '../../quickFixState'
import { toneIn, withCurvePoint, withLevelEnd } from '../pickTone'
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

it('looks at the photo as the tool gets it, without the tool itself', () => {
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 1
  state.levels.master.black = 0.2
  state.curves.master = [LINE[0], { x: 0.5, y: 0.7 }, LINE[1]]
  expect(Object.keys(stepsBefore('levels', state, null)[0])).toEqual(['exposure'])
  expect(Object.keys(stepsBefore('curves', state, null)[0]).sort()).toEqual(['exposure', 'levels'])
})
