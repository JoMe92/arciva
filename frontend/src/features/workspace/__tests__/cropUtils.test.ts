import { describe, expect, it } from 'vitest'
import type { CropRect } from '../types'
import {
  chooseOwnRatio,
  chooseRatio,
  createCropDraft,
  cropForPhoto,
  cropFromDraft,
  finishedSize,
  moveFrame,
  ratioLabel,
  ratioNumbers,
  resizeFrame,
  turnFrame,
  visibleFrame,
  withinPicture,
  type CropDraft,
} from '../cropUtils'

describe('a ratio on a developed scan', () => {
  // The holder is black on all sides of the picture.
  const picture = { x: 0.1, y: 0.05, width: 0.7, height: 0.85 }
  const saved = { rotation: 1.2, aspectRatio: null, rect: picture }
  const open = (crop: Parameters<typeof cropFromDraft>[0] | null, stored = saved) =>
    withinPicture(
      createCropDraft('scan', crop ? cropFromDraft(crop) : stored, 1.5),
      crop ? cropFromDraft(crop) : stored
    )
  const beyond = (frame: CropRect) =>
    Math.max(
      picture.x - frame.x,
      picture.y - frame.y,
      frame.x + frame.width - picture.x - picture.width,
      frame.y + frame.height - picture.y - picture.height
    )

  it.each(['5:4', '1:1', '2:1', 'original'] as const)('stays inside of the picture: %s', (id) => {
    const wide = chooseRatio(open(null), id)
    for (const next of [wide, turnFrame(wide)]) {
      const frame = visibleFrame(next)
      expect(beyond(frame)).toBeLessThan(1e-4)
      // It fills the picture in one direction.
      expect(Math.min(picture.width - frame.width, picture.height - frame.height)).toBeCloseTo(0, 4)
    }
  })

  it('does not get smaller with every ratio, also after it was stored', () => {
    const direct = visibleFrame(chooseRatio(open(null), '2:1'))
    const upright = turnFrame(chooseRatio(open(null), '5:4'))
    expect(visibleFrame(chooseRatio(turnFrame(upright), '2:1')).width).toBeCloseTo(direct.width, 4)
    expect(visibleFrame(turnFrame(chooseRatio(open(upright), '2:1'))).width).toBeCloseTo(
      direct.width,
      4
    )
  })

  it('takes what somebody has added by hand', () => {
    const larger = { ...open(null), frame: { x: 0, y: 0, width: 0.9, height: 0.9 } }
    expect(chooseRatio(larger, '1:1').frame.height).toBeCloseTo(0.9)
  })
})

const NO_CROP = { rotation: 0, aspectRatio: null, rect: null }
const draft = (changes: Partial<CropDraft> = {}, photoRatio = 1.5): CropDraft => ({
  ...createCropDraft('photo', NO_CROP, photoRatio),
  ...changes,
})
const shape = (frame: CropRect, photoRatio: number) => (frame.width / frame.height) * photoRatio

/** Distance of the farthest corner from the turned photo, 0 if all are inside. */
function outside(frame: CropRect, angle: number, photoRatio: number) {
  const radians = (angle * Math.PI) / 180
  let result = 0
  for (const x of [frame.x, frame.x + frame.width]) {
    for (const y of [frame.y, frame.y + frame.height]) {
      const px = (x - 0.5) * photoRatio
      const py = y - 0.5
      const localX = px * Math.cos(radians) + py * Math.sin(radians)
      const localY = py * Math.cos(radians) - px * Math.sin(radians)
      result = Math.max(result, Math.abs(localX) - photoRatio / 2, Math.abs(localY) - 0.5)
    }
  }
  return result
}

describe('crop frame', () => {
  it('keeps the opposite corner while resizing', () => {
    const start = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 }
    const frame = resizeFrame(draft(), start, 'nw', 0.1, 0.05)
    expect(frame.x + frame.width).toBeCloseTo(0.6)
    expect(frame.y + frame.height).toBeCloseTo(0.6)
    expect(frame.x).toBeCloseTo(0.3)
    expect(frame.y).toBeCloseTo(0.25)
  })

  it('keeps its size at the edge of the photo', () => {
    const start = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 }
    const frame = moveFrame(draft(), start, 2, 0.1)
    expect(frame.x).toBeCloseTo(0.6, 4)
    expect(frame.y).toBeCloseTo(0.3)
    expect(frame.width).toBe(0.4)
  })

  it('keeps the aspect ratio with every handle', () => {
    const square = chooseRatio(draft(), '1:1')
    const start = { x: 0.3, y: 0.275, width: 0.3, height: 0.45 }
    for (const handle of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const) {
      for (const [dx, dy] of [
        [0.1, 0.05],
        [-3, -3],
        [3, 3],
      ]) {
        const frame = resizeFrame(square, start, handle, dx, dy)
        expect(shape(frame, 1.5)).toBeCloseTo(1)
        expect(outside(frame, 0, 1.5)).toBeLessThan(1e-5)
      }
    }
  })

  it('resizes a fixed ratio by dragging in any direction', () => {
    const square = chooseRatio(draft(), '1:1')
    const start = { x: 0.3, y: 0.275, width: 0.3, height: 0.45 }
    const width = (dx: number, dy: number) => resizeFrame(square, start, 'se', dx, dy).width
    expect(width(-0.1, 0)).toBeLessThan(0.29)
    expect(width(0, -0.1)).toBeLessThan(0.29)
    expect(width(0.1, 0)).toBeGreaterThan(0.31)
    expect(width(0, 0.1)).toBeGreaterThan(0.31)
    // Along the diagonal, the corner stays under the pointer.
    expect(width(-0.1, -0.15)).toBeCloseTo(0.2)
  })

  it('never contains empty corners of a turned photo', () => {
    for (const photoRatio of [1.5, 0.67]) {
      for (const angle of [-45, -7, 3, 30]) {
        const turned = draft({ angle }, photoRatio)
        const start = visibleFrame(turned)
        const frames = [
          start,
          moveFrame(turned, start, 0.3, -0.2),
          resizeFrame(turned, start, 'se', 1, 1),
          resizeFrame(turned, resizeFrame(turned, start, 'nw', 0.3, 0.3), 'n', 0, -1),
        ]
        for (const frame of frames) {
          expect(outside(frame, angle, photoRatio)).toBeLessThan(1e-5)
          expect(frame.width).toBeGreaterThan(0.05)
        }
      }
    }
  })

  it('grows again when the angle goes back', () => {
    const turned = draft({ angle: 20 })
    expect(visibleFrame(turned).width).toBeLessThan(0.8)
    expect(visibleFrame({ ...turned, angle: 0 }).width).toBe(1)
  })

  it('follows the orientation of the photo and can be turned', () => {
    const portrait = chooseRatio(draft({}, 2 / 3), '4:3')
    expect(shape(visibleFrame(portrait), 2 / 3)).toBeCloseTo(3 / 4)
    expect(shape(visibleFrame(turnFrame(portrait)), 2 / 3)).toBeCloseTo(4 / 3)
  })
})

describe('own ratio', () => {
  it('starts with the shape of the frame and takes other numbers', () => {
    const start = chooseRatio(draft({ frame: { x: 0, y: 0, width: 0.5, height: 1 } }), 'own')
    expect(start.ratio).toBeCloseTo(0.75)
    const wide = chooseOwnRatio(start, 2.39, 1)
    expect(shape(visibleFrame(wide), 1.5)).toBeCloseTo(2.39)
    expect(wide.ratioId).toBe('own')
  })

  it('is kept as own after opening the crop again', () => {
    const crop = cropFromDraft(chooseOwnRatio(draft(), 7, 5))
    const reopened = createCropDraft('photo', crop, 1.5)
    expect(reopened.ratioId).toBe('own')
    expect(ratioNumbers(reopened.ratio!)).toEqual([7, 5])
  })

  it('ignores numbers that make no frame', () => {
    const start = draft()
    for (const [width, height] of [
      [0, 1],
      [1, 0],
      [-3, 2],
      [NaN, 2],
      [500, 1],
      [1, 500],
    ])
      expect(chooseOwnRatio(start, width, height)).toBe(start)
  })

  it('writes ratios with small numbers', () => {
    expect(ratioNumbers(3 / 2)).toEqual([3, 2])
    expect(ratioNumbers(5 / 7)).toEqual([5, 7])
    expect(ratioNumbers(2.391)).toEqual([2.39, 1])
    expect(ratioNumbers(1 / 2.391)).toEqual([1, 2.39])
  })
})

describe('formats for posts and stories', () => {
  it('names them as the frame will be, also before one is chosen', () => {
    expect(ratioLabel('5:4', draft())).toBe('5:4')
    const turned = turnFrame(draft())
    expect(turned.ratio).toBeNull()
    expect(ratioLabel('16:9', turned)).toBe('9:16')
    expect(chooseRatio(turned, '16:9').ratio).toBeCloseTo(9 / 16)
    expect(ratioLabel('5:4', { ...draft(), photoRatio: 2 / 3 })).toBe('4:5')
    expect(ratioLabel('Free', turned)).toBe('Free')
  })

  it('names them as the frame is after turning a format of its own', () => {
    const upright = turnFrame(chooseRatio(draft(), '5:4'))
    const original = turnFrame(chooseRatio(upright, 'original'))
    expect(original.ratio).toBeCloseTo(2 / 3)
    expect(ratioLabel('5:4', original)).toBe('4:5')
    const wide = turnFrame(original)
    expect(wide.ratio).toBeCloseTo(1.5)
    expect(ratioLabel('5:4', wide)).toBe('5:4')
    const own = turnFrame(chooseOwnRatio(chooseRatio(upright, 'own'), 7, 5))
    expect(ratioLabel('16:9', own)).toBe('9:16')
    const square = turnFrame(chooseRatio(draft(), '1:1'))
    expect(ratioLabel('5:4', square)).toBe('4:5')
  })

  it('stays upright for the next format, and after opening it again', () => {
    const story = chooseRatio(turnFrame(chooseRatio(draft(), '5:4')), '16:9')
    expect(story.ratio).toBeCloseTo(9 / 16)
    const reopened = createCropDraft('photo', cropFromDraft(story), 1.5)
    expect(ratioLabel('16:9', reopened)).toBe('9:16')
  })
})

describe('stored crop', () => {
  it('stores nothing if nothing is cut off', () => {
    expect(cropFromDraft(chooseRatio(draft(), 'original'))).toEqual(NO_CROP)
  })

  it('is the same after opening it again', () => {
    const crop = cropFromDraft({ ...chooseRatio(draft(), '4:3'), angle: 5 })
    const reopened = createCropDraft('photo', crop, 1.5)
    expect(crop.rotation).toBe(-5)
    expect(reopened.angle).toBe(5)
    expect(reopened.ratioId).toBe('4:3')
    expect(cropFromDraft(reopened)).toEqual(crop)
  })

  it('opens crops from earlier versions, which have no frame', () => {
    const { frame } = createCropDraft('photo', { ...NO_CROP, aspectRatio: 1 }, 1.5)
    expect(frame.width).toBeCloseTo(2 / 3)
    expect(frame.x).toBeCloseTo(1 / 6)
  })

  it('keeps the shape on photos of another shape', () => {
    const crop = cropFromDraft({ ...chooseRatio(draft(), '1:1'), angle: 5 })
    const other = cropForPhoto(crop, 1.5, 2 / 3)
    expect(shape(other.rect!, 2 / 3)).toBeCloseTo(1, 3)
    expect(outside(other.rect!, 5, 2 / 3)).toBeLessThan(1e-4)
    expect(cropForPhoto(crop, 1.5, 1.5)).toBe(crop)
  })

  it('keeps a chosen ratio that the photo already has, for the other photos', () => {
    const square = createCropDraft('a', NO_CROP, 1)
    const crop = cropFromDraft(chooseRatio(square, '1:1'))
    expect(crop).toEqual({ rotation: 0, aspectRatio: 1, rect: null })
    expect(cropForPhoto(crop, 1, 2 / 3).aspectRatio).toBe(1)
    expect(cropFromDraft(createCropDraft('a', crop, 1))).toEqual(crop)
    expect(cropFromDraft(chooseRatio(square, 'original'))).toEqual(NO_CROP)
  })

  it('follows a diagonal drag on a turned photo', () => {
    const start = { x: 0.1, y: 0.1, width: 0.35, height: 0.4 }
    const turned = { ...draft(), angle: 30, frame: start }
    const frame = resizeFrame(turned, start, 'nw', -0.07, 0.18)
    expect(frame.x).toBeCloseTo(0.03)
    expect(frame.y).toBeCloseTo(0.28)
  })
})

describe('finishedSize', () => {
  const size = { width: 6000, height: 4000 }
  const crop = { rotation: 0, aspectRatio: null, rect: null }

  it('counts the pixels that are left after the crop', () => {
    expect(finishedSize(size, undefined)).toEqual(size)
    expect(finishedSize(size, { ...crop, rect: { x: 0, y: 0, width: 0.5, height: 0.25 } })).toEqual(
      { width: 3000, height: 1000 }
    )
    expect(finishedSize(size, { ...crop, aspectRatio: 1 })).toEqual({ width: 4000, height: 4000 })
    // Whole pixels, as the renderer gives them.
    const rect = { x: 0, y: 0, width: 1 / 3.1, height: 0.3331 }
    expect(finishedSize(size, { ...crop, rect })).toEqual({ width: 1935, height: 1332 })
  })

  it('does not take the shape of a photo for its size', () => {
    expect(finishedSize({ width: 1.5, height: 1 }, crop)).toBeNull()
  })
})
