import { describe, expect, it } from 'vitest'
import type { ChartReading, ColorChart, Corners } from '../../../shared/api/colorProfiles'
import { developmentOf, createDefaultQuickFixState } from '../../workspace/quickFixState'
import { DEFAULT_CORNERS, gridPlaces, moveCorner, turnCorners } from '../chartPlaces'
import { calibrationForEdits, warningText, withLight } from '../colorValues'
import { editsForTable } from '../TableTool'

const chart = (kelvin: number, matrix: number[]): ColorChart => ({
  miss: null,
  corners: DEFAULT_CORNERS,
  reading: { matrix, average: 1, worst: 3, before: 4 } as ChartReading,
  raw: true,
  camera: 'X-T5',
  kelvin,
  neutral: [0.5, 1, 0.7],
  from_xyz: null,
  to_rec2020: null,
})
const MATRIX = [0.1234567, 0, 0, 0, 0, 0]

describe('places of the patches', () => {
  it('lie in the middle of the fields', () => {
    const square: Corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    const places = gridPlaces(square)
    expect(places).toHaveLength(24)
    expect(places[0][0]).toBeCloseTo(1 / 12)
    expect(places[0][1]).toBeCloseTo(1 / 8)
    expect(places[23][0]).toBeCloseTo(11 / 12)
    expect(places[23][1]).toBeCloseTo(7 / 8)
  })

  it('keep the corners in the photo, and refuse a crossed frame', () => {
    expect(moveCorner(DEFAULT_CORNERS, 0, [-1, 0.2])[0]).toEqual([0, 0.2])
    expect(moveCorner(DEFAULT_CORNERS, 0, [0.9, 0.9])).toBe(DEFAULT_CORNERS)
  })

  it('are the same again after four quarters', () => {
    let corners = DEFAULT_CORNERS
    for (let turn = 0; turn < 4; turn += 1) corners = turnCorners(corners)
    expect(corners).toEqual(DEFAULT_CORNERS)
  })
})

describe('calibrations', () => {
  it('collect lights, and replace the one of the same name', () => {
    const sun = withLight(null, chart(5500, MATRIX), 'Sun', 'current')
    const both = withLight(sun, chart(2900, MATRIX), 'Lamp', 'current')
    expect(both.lights.map(({ label }) => label)).toEqual(['Lamp', 'Sun'])
    const again = withLight(both, chart(5000, MATRIX), ' Sun ', 'current')
    expect(again.lights.map(({ kelvin }) => kelvin)).toEqual([2900, 5000])
  })

  it('become short values in the edits of a photo', () => {
    const calibration = withLight(null, chart(5503.4, MATRIX), 'Sun', 'current')
    const values = calibrationForEdits({ id: 'c1', name: 'X-T5', calibration })
    expect(values).toEqual({
      id: 'c1',
      name: 'X-T5',
      lights: [{ kelvin: 5503, matrix: [0.12346, 0, 0, 0, 0, 0] }],
    })
    const state = createDefaultQuickFixState()
    expect(developmentOf(state)).toBeFalsy()
    state.calibration.camera = values
    expect(developmentOf(state)).toEqual({ calibration: values })
  })
})

it('names the patches of a warning, or counts them', () => {
  expect(warningText({ kind: 'too-bright', patches: [18, 19], stops: null })).toContain(
    'white, light gray'
  )
  expect(warningText({ kind: 'covered', patches: [0, 1, 2, 3, 4], stops: null })).toContain(
    '5 patches'
  )
})

it('takes only tones and colors into a lookup table', () => {
  const state = createDefaultQuickFixState()
  expect(editsForTable(state)).toBeNull()
  state.vignette.amount = -0.5
  state.crop.rotation = 3
  expect(editsForTable(state)).toBeNull()
  state.exposure.exposure = 0.5
  expect(Object.keys(editsForTable(state)!)).toEqual(['exposure'])
})
