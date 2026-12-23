import { describe, expect, it } from 'vitest'
import { boundsOf, grow, resample, soften, toCoverage } from '../masks'
import { answersBySize, bestAnswer } from '../objectMask'
import { placeOf, surroundings } from '../removal'

const filled = (width: number, height: number, inside: (x: number, y: number) => boolean) =>
  Uint8Array.from({ length: width * height }, (_, at) =>
    inside(at % width, Math.floor(at / width)) ? 255 : 0
  )

describe('masks', () => {
  it('keeps its place in another size', () => {
    const mask = filled(8, 8, (x) => x < 4)
    const larger = resample(mask, [8, 8], [32, 16])
    expect([larger[0], larger[12], larger[19], larger[31]]).toEqual([255, 255, 0, 0])
    expect(larger[15]).toBeGreaterThan(128)
    expect(larger[16]).toBeLessThan(128)
    // The right half has nothing.
    expect(Math.max(...resample(mask, [8, 8], [8, 8], [0.6, 0, 0.4, 1]))).toBe(0)
  })

  it('grows and softens in all directions', () => {
    const dot = filled(9, 7, (x, y) => x === 4 && y === 3)
    expect(boundsOf(dot, 9, 7)).toEqual([4, 3, 5, 4])
    expect(boundsOf(grow(dot, 9, 7, 2), 9, 7)).toEqual([2, 1, 7, 6])
    const soft = soften(grow(dot, 9, 7, 2), 9, 7, 1)
    expect(soft[3 * 9 + 4]).toBe(255)
    expect(soft[3 * 9 + 2]).toBe(170)
    expect(soft[3 * 9 + 1]).toBe(85)
    expect(boundsOf(new Uint8Array(63), 9, 7)).toBeNull()
  })

  it('takes the sure places completely', () => {
    const [none, half, all] = toCoverage(Uint8Array.from([0, 128, 255]))
    expect(none).toBe(0)
    expect(Math.abs(half - 128)).toBeLessThan(4)
    expect(all).toBe(255)
  })
})

describe('answers', () => {
  const mask = (count: number) => filled(16, 16, (x, y) => y * 16 + x < count)
  it('go from small to large without empty ones', () => {
    const found = { scores: [0.5, 0.9, 0.7], masks: [mask(90), mask(0), mask(10)] }
    expect(answersBySize(found)).toEqual([2, 0])
    expect(bestAnswer(found)).toBe(2)
    expect(bestAnswer({ scores: [1, 1, 1], masks: [mask(0), mask(0), mask(0)] })).toBeNull()
  })
})

describe('the part that is replaced', () => {
  const stroke = {
    points: [0.5, 0.5, 0.6, 0.5],
    radius: 0.05,
    hardness: 1,
    opacity: 1,
    erase: false,
  }

  it('covers the strokes with their width', () => {
    const place = placeOf({ strokes: [stroke] }, 2)!
    ;[0.45, 0.4, 0.2, 0.2].forEach((value, at) => expect(place[at]).toBeCloseTo(value))
  })

  it('covers a mask', () => {
    const found = filled(10, 10, (x, y) => x >= 2 && x < 5 && y >= 6)
    const place = placeOf({ mask: found, width: 10, height: 10 }, 1)!
    ;[0.2, 0.6, 0.3, 0.4].forEach((value, at) => expect(place[at]).toBeCloseTo(value))
    expect(placeOf({ mask: new Uint8Array(100), width: 10, height: 10 }, 1)).toBeNull()
  })

  it('has surroundings on all sides, but never outside of the photo', () => {
    const [x, y, width, height] = surroundings([0.45, 0.4, 0.2, 0.2], 2)
    // A square in pixels.
    expect(width).toBeCloseTo(0.4)
    expect(height).toBeCloseTo(0.8)
    expect(x + width / 2).toBeCloseTo(0.55)
    expect(y + height / 2).toBeCloseTo(0.5)
    expect(surroundings([0, 0, 0.01, 0.01], 1)).toEqual([0, 0, 0.1, 0.1])
    expect(surroundings([0.1, 0, 0.9, 1], 2)).toEqual([0, 0, 1, 1])
  })
})
