import { expect, it } from 'vitest'
import { clientMark } from '../clientMarks'
import { CROP_DEFAULTS, GEOMETRY_DEFAULTS } from '../edits/crop'
import { createPhotoMap } from '../layers/photoMap'
import type { Shape } from '../../../visitor/api'

const whole = createPhotoMap(CROP_DEFAULTS, GEOMETRY_DEFAULTS, 1.5)
const crop = { ...CROP_DEFAULTS, rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } }
const middle = createPhotoMap(crop, GEOMETRY_DEFAULTS, 1.5)
const point: Shape = { kind: 'point', points: [[0.25, 0.5]] }

it('undoes the shared crop and follows a later clockwise turn and mirror', () => {
  const flipped = createPhotoMap(CROP_DEFAULTS, { ...GEOMETRY_DEFAULTS, flipVertical: true }, 2 / 3)
  const mark = clientMark(point, { turn: 3, crop }, flipped, 2 / 3, 0)
  expect(mark?.anchor).toEqual([0.5, 0.625])
  expect(clientMark(point, { turn: 0 }, middle, 1.5, 0)?.anchor).toEqual([0, 0.5])
})

it('maps all four corners of an area through a changed angle', () => {
  const angled = createPhotoMap({ ...CROP_DEFAULTS, rotation: 12 }, GEOMETRY_DEFAULTS, 1.5)
  const area: Shape = {
    kind: 'area',
    points: [
      [0.4, 0.3],
      [0.6, 0.7],
    ],
  }
  const mark = clientMark(area, { turn: 0 }, angled, 1.5, 0)!
  expect(mark.shape.kind).toBe('line')
  expect(mark.shape.points).toHaveLength(5)
  expect(mark.shape.points[0]).toEqual(mark.shape.points[4])
  expect(mark.shape.points[0][1]).not.toBeCloseTo(mark.shape.points[1][1])
})

it('distinguishes a hidden mark from a line across the crop or an area around it', () => {
  const points: Shape['points'] = [
    [0, 0],
    [1, 1],
  ]
  const locate = (shape: Shape) => clientMark(shape, { turn: 0 }, middle, 1.5, 0)
  expect(locate({ kind: 'point', points: [[0.1, 0.1]] })).toBeNull()
  expect(
    locate({
      kind: 'line',
      points: [
        [0, 0.2],
        [1, 0.2],
      ],
    })
  ).toBeNull()
  expect(locate({ kind: 'arrow', points })?.anchor).toEqual([0, 0])
  expect(locate({ kind: 'area', points })?.anchor).toEqual([0.5, 0.5])
  expect(clientMark(point, { turn: 0 }, whole, 1.5, 0)?.anchor).toEqual(point.points[0])
})
