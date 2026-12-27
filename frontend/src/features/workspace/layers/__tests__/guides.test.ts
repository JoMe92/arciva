import { describe, expect, it } from 'vitest'
import { createDefaultQuickFixState } from '../../quickFixState'
import { alignWithGuides, cropInside, uncropped, type Framing, type Guide } from '../guides'
import { createPhotoMap } from '../photoMap'
import type { Position } from '../types'

const RATIO = 1.5
const start = (): Framing => {
  const { crop, geometry } = createDefaultQuickFixState()
  return { crop, geometry }
}
const mapOf = ({ crop, geometry }: Framing) => createPhotoMap(uncropped(crop), geometry, RATIO)

/** Lines that are straight once the photo has this framing. */
function linesFor(framing: Framing, frame: [Position, Position, boolean][]): Guide[] {
  const { toPhoto } = mapOf(framing)
  return frame.map(([from, to, upright]) => ({
    from: toPhoto(...from),
    to: toPhoto(...to),
    upright,
  }))
}
const framed = (rotation: number, vertical: number, horizontal: number): Framing => {
  const { crop, geometry } = start()
  return { crop: { ...crop, rotation }, geometry: { ...geometry, vertical, horizontal } }
}
const UPRIGHTS: [Position, Position, boolean][] = [
  [[0.25, 0.2], [0.25, 0.8], true],
  [[0.75, 0.3], [0.75, 0.7], true],
]
const LEVELS: [Position, Position, boolean][] = [
  [[0.2, 0.3], [0.8, 0.3], false],
  [[0.3, 0.7], [0.7, 0.7], false],
]

function slants(guides: Guide[], framing: Framing) {
  const { toFrame } = mapOf(framing)
  return guides.map(({ from, to, upright }) => {
    const [a, b] = [toFrame(...from), toFrame(...to)]
    const [dx, dy] = [(b[0] - a[0]) * RATIO, b[1] - a[1]]
    return Math.abs((Math.atan2(upright ? dx : dy, upright ? dy : dx) * 180) / Math.PI)
  })
}

describe('alignWithGuides', () => {
  it('only turns the photo for one line', () => {
    const guides = linesFor(framed(4, 0, 0), [UPRIGHTS[0]])
    const { crop, geometry } = alignWithGuides(guides, start(), RATIO)
    expect(crop.rotation).toBeCloseTo(4, 1)
    expect(geometry).toEqual(start().geometry)
  })

  it.each([
    ['two upright lines', 3, 0.5, 0, UPRIGHTS],
    ['two level lines', -2, 0, -0.4, LEVELS],
    ['four lines', 2, -0.4, 0.3, [...UPRIGHTS, ...LEVELS]],
    ['three lines', 1, 0.3, 0.1, [...UPRIGHTS, LEVELS[0]]],
  ] as const)('makes %s straight', (_, rotation, vertical, horizontal, frame) => {
    const guides = linesFor(framed(rotation, vertical, horizontal), [...frame])
    const result = alignWithGuides(guides, start(), RATIO)
    for (const degrees of slants(guides, result)) expect(degrees).toBeLessThan(0.15)
  })

  it('shows nothing beside the photo, and keeps a crop that fits', () => {
    const guides = linesFor(framed(3, 0.6, 0), UPRIGHTS)
    const { crop, geometry } = alignWithGuides(guides, start(), RATIO)
    const { toPhoto } = createPhotoMap(crop, geometry, RATIO)
    const corners = [toPhoto(0, 0), toPhoto(1, 0), toPhoto(0, 1), toPhoto(1, 1)].flat()
    expect(Math.min(...corners)).toBeGreaterThan(-1e-3)
    expect(Math.max(...corners)).toBeLessThan(1 + 1e-3)

    const small = {
      rotation: 0,
      aspectRatio: null,
      rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
    }
    expect(cropInside(small, geometry, RATIO)).toEqual(small)
  })

  it('gives back the start without lines, and does nothing to straight ones', () => {
    const before = start()
    expect(alignWithGuides([], before, RATIO)).toBe(before)
    expect(alignWithGuides(linesFor(before, UPRIGHTS), before, RATIO)).toEqual(before)
  })

  it('stays within what the sliders can do', () => {
    const guides: Guide[] = [
      { from: [0.1, 0.9], to: [0.48, 0.1], upright: true },
      { from: [0.9, 0.9], to: [0.52, 0.1], upright: true },
    ]
    const { crop, geometry } = alignWithGuides(guides, start(), RATIO)
    expect(Math.abs(geometry.vertical)).toBeLessThanOrEqual(1)
    expect(crop.rect!.width).toBeGreaterThan(0.1)
  })
})
